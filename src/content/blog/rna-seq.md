---
title: "RNA-seq 分析流程"
description: "从 NCBI SRA 双端测序数据出发，介绍质控、剪接比对、表达定量、差异表达、火山图和功能富集。"
section: sharing
pubDate: 2026-12-02
tags: [生信组学, RNA-seq, 转录组, 生物信息学]
draft: false
---

RNA-seq 转录组测序用于比较物种在不同处理/组织/时期的基因表达情况。这里以常见的 bulk 双端短读长数据为例，从原始测序文件 FASTQ 到基因表达矩阵，再检验处理组和对照组的差异。

**流程速览：** NCBI Run → FASTQ → 质控与修剪 → 剪接比对 → 表达定量 → 差异分析 → 结果解读与功能富集。

## 1. 先整理样本和参考文件

- **样本。** 在 NCBI SRA Run Selector 下载样本表，核对 `Run`、`BioSample`、`LibraryLayout` 和处理条件。下文以同一物种、双端 Illumina 测序、两组各三个独立生物学重复为例。建议额外保留一张 Run 对照表，记录每个 SRR 对应的本地样本名。
- **重复。** 同一文库拆成多个 Run 时，可分别导出，再按同一 Run 顺序分别合并 R1 和 R2。独立生物学重复各自保留一列计数。
- **参考。** 准备 `genome.fa` 和 `genome.gtf/gff/gff3`，使用同一物种、同一组装版本的参考基因组和注释，并检查染色体命名一致。
- **运行环境。** Shell 示例在 Linux 或 WSL 的 Bash 中执行。[NCBI Run Selector](https://www.ncbi.nlm.nih.gov/sra/docs/sradownload/)

新建 `samples.csv`。第一列和后续命令里的样本 ID、文件名一一对应。

```txt
sample,condition
C1,control
C2,control
C3,control
T1,treated
T2,treated
T3,treated
```

### 注释文件只有 GFF3 时

优先使用注释提供方随**同一版基因组**发布的 GTF。只有 GFF3 时，可用 `gffread` 生成下文统一使用的 `genome.gtf`。GFF3 通过第 9 列的 `ID` 和 `Parent` 记录基因、转录本和外显子之间的关系，转换后要核对这些归属。[NCBI GFF3 说明](https://www.ncbi.nlm.nih.gov/datasets/docs/v2/reference-docs/file-formats/annotation-files/about-ncbi-gff3/)

```bash
gffread -E -T genome.gff3 -o genome.gtf 2> gffread.log

# 抽查前三条外显子的染色体名和属性
awk -F '\t' '$3 == "exon" {print $1, $9; if (++n == 3) exit}' genome.gtf

# 列出 GTF 中存在、但参考 FASTA 中缺失的外显子序列名
samtools faidx genome.fa
comm -23 <(awk -F '\t' '$3 == "exon" {print $1}' genome.gtf | sort -u) \
         <(cut -f 1 genome.fa.fai | sort -u)
```

- `-T` 输出 GTF，`-o` 指定输出文件，`-E` 将重复转录本 ID 等问题报告到 `gffread.log`。检查 `exon` 行是否有 `gene_id` 和 `transcript_id`，同一基因的不同转录本应共享同一个 `gene_id`。`comm` 无输出表示外显子的序列名均出现在 FASTA 中，组装版本仍需通过来源或版本号确认。[gffread 文档](https://ccb.jhu.edu/software/stringtie/gff.shtml#gffread)
- 如果转换结果缺外显子或基因 ID，先回查原 GFF3 的 `Parent` 层级，也可尝试 `agat_convert_sp_gff2gtf.pl --gff genome.gff3 -o genome.agat.gtf`，再核对转换前后的基因与转录本归属。[AGAT 文档](https://agat.readthedocs.io/en/latest/tools/agat_convert_sp_gff2gtf.html)
- **直接用 GFF3 的情况。** StringTie 的 `-G` 支持直接传入 `genome.gff3`。如果要沿用下文的 HISAT2 剪接位点提取和 featureCounts 基因计数，统一使用上面生成的 GTF 更方便。尤其要注意，GFF3 中外显子的 `Parent` 通常指向转录本，把它交给 featureCounts 的 `-g` 会按转录本分组。[StringTie 手册](https://ccb.jhu.edu/software/stringtie/index.shtml?t=manual) · [HISAT2 剪接位点提取脚本](https://github.com/DaehwanKimLab/hisat2/blob/master/hisat2_extract_splice_sites.py) · [featureCounts 文档](https://subread.sourceforge.net/featureCounts.html)

## 2. 将 NCBI Run 转为压缩 FASTQ

先在 Run Browser 的 **Type** 栏确认下载格式。`.1` 和 `.lite.1` 常见于网页下载，SRA Normalized 和 SRA Lite 的本地标准文件名分别用 `.sra` 和 `.sralite`。Normalized 保留逐碱基质量值。Lite 导出的同一条 read 内使用统一的简化质量值，依赖逐碱基质量的分析优先选择 Normalized。[NCBI SRA 格式说明](https://www.ncbi.nlm.nih.gov/sra/docs/sra-data-formats/)

以下用一个双端 Run 演示，替换 Run 号和对应的样本名。已用 `prefetch` 下载时可以直接使用下载目录。若手工下载了 SRA 归档，把文件复制到以 Run 号命名的目录，再按实际格式使用下方对应的文件名。

```bash
conda install -c conda-forge -c bioconda sra-tools

run=SRRXXXXXXX
sample=C1
archive="sra/$run"
mkdir -p "$archive" fastq "tmp/$run"

# 未下载时用这一行
# prefetch "$run" -O "$archive"
# 已手工下载时，按实际格式选择一行，并替换下载路径
# cp "downloads/$run.1" "$archive/$run.sra"
# cp "downloads/$run.lite.1" "$archive/$run.sralite"

vdb-validate "$archive"
```

归档校验通过后，下面两种转换方式选一种。

**fasterq-dump（推荐）**。用 `-e` 设置线程数，`-O` 指定输出目录，`-t` 指定临时目录。`--split-3` 将配对 reads 分别写到 `_1.fastq` 和 `_2.fastq`，未配对 reads 另存为 `.fastq`。转换和临时文件都需要预留空间。

```bash
fasterq-dump --split-3 -p -e 8 -O fastq -t "tmp/$run" "$archive"
gzip "fastq/${run}_1.fastq" "fastq/${run}_2.fastq"
```

**fastq-dump**。用 `--gzip` 在导出时压缩双端文件。

```bash
fastq-dump --split-3 --skip-technical --gzip -O fastq "$archive"
```

确认 R1、R2 均存在后，按样本表重命名。对其余 Run 重复相同流程。单端 Run 会输出单个 FASTQ，需使用对应的单端质控和比对参数。[SRA Toolkit 指南](https://github.com/ncbi/sra-tools/wiki/08.-prefetch-and-fasterq-dump)

```bash
mv "fastq/${run}_1.fastq.gz" "fastq/${sample}_R1.fastq.gz"
mv "fastq/${run}_2.fastq.gz" "fastq/${sample}_R2.fastq.gz"
```

## 3. 检查 FASTQ、剪接头和过滤低质量 reads

fastp 和 FastQC + Cutadapt 任选一套。两套流程都把修剪后的配对文件写到 `clean/`，供后续比对。先创建输出目录。

```bash
mkdir -p clean qc
```

### A（推荐）fastp 一次完成质控和修剪

```bash
for s in C1 C2 C3 T1 T2 T3; do
  fastp -i "fastq/${s}_R1.fastq.gz" -I "fastq/${s}_R2.fastq.gz" \
    -o "clean/${s}_R1.fastq.gz" -O "clean/${s}_R2.fastq.gz" \
    --detect_adapter_for_pe --length_required 30 -w 8 \
    -h "qc/${s}.fastp.html" -j "qc/${s}.fastp.json"
done
```

- `-i/-I` 是 R1/R2 输入，`-o/-O` 是对应输出。`--detect_adapter_for_pe` 开启双端接头自动检测。`--length_required 30` 设定最短 read 为 30 bp，`-w` 设置线程数。
- 打开 HTML 报告，比较修剪前后的接头、长度分布、碱基质量和保留读数。SRA Lite 的碱基质量图应结合其简化质量编码来读。[fastp 文档](https://github.com/OpenGene/fastp)

### B. FastQC + Cutadapt 显式指定接头

先按建库试剂盒准备 `adapters_R1.fa` 和 `adapters_R2.fa`，各存放对应测序端需要剪除的 3′ 接头序列。

```bash
mkdir -p qc/before qc/after
fastqc --outdir qc/before fastq/*.fastq.gz
for s in C1 C2 C3 T1 T2 T3; do
  cutadapt -j 8 -a file:adapters_R1.fa -A file:adapters_R2.fa \
    -m 30 -o "clean/${s}_R1.fastq.gz" -p "clean/${s}_R2.fastq.gz" \
    "fastq/${s}_R1.fastq.gz" "fastq/${s}_R2.fastq.gz" > "qc/${s}.cutadapt.log"
done
fastqc --outdir qc/after clean/*.fastq.gz
```

`-a/-A` 设置 R1/R2 的 3′ 接头，`-o/-p` 指定双端输出，`-m 30` 过滤修剪后的过短片段。本例示范接头和长度过滤。有完整质量值且需要按质量修剪时，可按质控结果加入 `-q 20` 等阈值。fastp 适合用一套命令处理常见文库，Cutadapt 适合接头序列已知、希望显式控制剪切规则的项目。[FastQC 官方说明](https://www.bioinformatics.babraham.ac.uk/projects/fastqc/) · [Cutadapt 双端修剪](https://cutadapt.readthedocs.io/en/stable/guide.html#trimming-paired-end-reads)

## 4. 用 HISAT2 或 STAR 做剪接比对

RNA-seq 的 read 可能跨越两个外显子。剪接感知比对器可以将一条 read 正确对到跨内含子的两个基因组区间。比对主分析时，所有样本用同一个比对器和同一套参数。

### A. HISAT2

```bash
set -o pipefail
mkdir -p index bam/hisat2 qc/hisat2
#建立基因组索引
hisat2-build -p 8 genome.fa index/hisat2
hisat2_extract_splice_sites.py genome.gtf > index/splice_sites.tsv
#hisat2
for s in C1 C2 C3 T1 T2 T3; do
  hisat2 -p 8 -x index/hisat2 --dta --new-summary \
    --known-splicesite-infile index/splice_sites.tsv \
    -1 "clean/${s}_R1.fastq.gz" -2 "clean/${s}_R2.fastq.gz" \
    2> "qc/hisat2/${s}.log" | samtools sort -@ 2 -o "bam/hisat2/${s}.bam" -
done
```

`-x` 指向索引前缀，`-1/-2` 指向双端 FASTQ。`--known-splicesite-infile` 让比对利用 GTF 中已有的剪接位点。`--dta` 建议添加该参数，为下游 StringTie 提供适合转录本分析的比对。SAM 输出经 `samtools sort` 转为坐标排序 BAM。`--new-summary` 让 MultiQC 能识别比对日志。[HISAT2 手册](https://daehwankimlab.github.io/hisat2/manual/) · [MultiQC 的 HISAT2 模块](https://docs.seqera.io/multiqc/modules/hisat2/)

### B. STAR

```bash
mkdir -p index/star bam/star qc/star
STAR --runMode genomeGenerate --runThreadN 8 --genomeDir index/star \
  --genomeFastaFiles genome.fa --sjdbGTFfile genome.gtf --sjdbOverhang 149

for s in C1 C2 C3 T1 T2 T3; do
  STAR --runThreadN 8 --genomeDir index/star \
    --readFilesIn "clean/${s}_R1.fastq.gz" "clean/${s}_R2.fastq.gz" \
    --readFilesCommand zcat --outSAMtype BAM SortedByCoordinate \
    --outSAMstrandField intronMotif \
    --outFileNamePrefix "qc/star/${s}."
  mv "qc/star/${s}.Aligned.sortedByCoord.out.bam" "bam/star/${s}.bam"
done
```

`--sjdbGTFfile` 把已注释的剪接位点纳入索引，`--sjdbOverhang` 通常设为单端最大读长减 1，150 bp 示例取 149。`zcat` 读取 gzip 压缩的 FASTQ。`--outSAMstrandField intronMotif` 为 StringTie 所需的剪接比对写入链方向信息，也会过滤部分方向不一致或非典型内含子的比对。只用 featureCounts 定量时，可省略此项。[STAR 参数说明](https://github.com/alexdobin/STAR/blob/master/source/parametersDefault) · [StringTie 输入要求](https://ccb.jhu.edu/software/stringtie/index.shtml?t=manual)

### 怎么比较两种比对器

| 比较项 | HISAT2 | STAR |
| --- | --- | --- |
| 计算资源 | 通常占用内存较少，适合内存有限的环境 | 通常比对快，建索引和坐标排序要预留内存 |
| 主要输出 | 排序 BAM 和比对摘要 | 排序 BAM、`Log.final.out` 和剪接位点表 `SJ.out.tab` |
| 下游衔接 | `--dta` 用于 StringTie | 用于 StringTie 时设置 `--outSAMstrandField intronMotif` |

## 5. 表达定量

差异表达分析使用 featureCounts 输出的基因计数矩阵。把下列变量指向所选比对器的 BAM 输出目录。

```bash
bam_dir=bam/hisat2  # 使用 STAR 时改为 bam/star
mkdir -p quant
```

### featureCounts 生成基因计数

```bash
featureCounts -T 8 -p --countReadPairs -s 0 -t exon -g gene_id \
  -a genome.gtf -o quant/gene_counts.tsv "${bam_dir}"/*.bam
```

`-p --countReadPairs` 按双端片段计数。`-t exon -g gene_id` 指的是按外显子归属汇总到基因（`-t`对应gtf文件的第三列，`-g`对应第九列，根据具体情况进行调整）。`-s 0` 用于非链特异文库，链特异文库按建库方向选择 `-s 1`（正向）或 `-s 2`（反向）。输出包括未经归一化的基因计数矩阵和 `.summary` 分配统计。[featureCounts 官方示例](https://subread.sourceforge.net/featureCounts.html)

### 可选：StringTie

**StringTie 输出表达量。** 转录本的 TPM 和 FPKM 会写在 GTF 的第 9 列。加上 `-A` 可另外导出一张含基因 TPM 和 FPKM 的表。只需要查看或展示 TPM 时，运行这一段即可。[StringTie 输出说明](https://ccb.jhu.edu/software/stringtie/index.shtml?t=manual)

```bash
mkdir -p quant/stringtie
for s in C1 C2 C3 T1 T2 T3; do
  stringtie "${bam_dir}/${s}.bam" -p 8 -e -G genome.gtf \
    -A "quant/stringtie/${s}.gene_abund.tsv" \
    -o "quant/stringtie/${s}.gtf"
done
```

`-e -G` 只对参考注释中的转录本估计表达，各样本用同一份 GTF。若目的是**发现新转录本**，去掉 `-e` 后可继续用 `-G` 提供参考注释。

由于 StringTie 默认生成的不是原始计数矩阵，下游差异表达分析推荐直接使用 featureCounts 的输出。（如果想继续用 StringTie 做下游的差异分析，可以参考 StringTie 的**`prepDE.py3`** 脚本，此处不赘述。）

### 进入统计前检查哪些指标

```bash
multiqc qc quant -o qc/multiqc
```

对照各样本的测序量、修剪后保留比例、比对统计和 featureCounts 分配率。[MultiQC 文档](https://docs.seqera.io/multiqc/)

## 6. 差异表达分析：DESeq2 或 edgeR

### 读入矩阵并对齐样本表

进入 R 后，读入 featureCounts 生成的 `quant/gene_counts.tsv`。所需统计包和富集包可通过 `BiocManager::install()` 安装。

```r
# featureCounts：前六列是注释，后面是样本计数
fc <- read.delim('quant/gene_counts.tsv', comment.char = '#', check.names = FALSE)
cts <- as.matrix(fc[, -(1:6), drop = FALSE])
rownames(cts) <- fc$Geneid
colnames(cts) <- sub('[.]bam$', '', basename(colnames(cts)))
```

先检查样本 ID，再将样本表按计数矩阵的列顺序排列。

```r
meta <- read.csv('samples.csv', row.names = 'sample')
stopifnot(!anyDuplicated(colnames(cts)), setequal(colnames(cts), rownames(meta)))
meta <- meta[colnames(cts), , drop = FALSE]
meta$condition <- factor(meta$condition, levels = c('control', 'treated'))
stopifnot(!anyNA(meta$condition), all(table(meta$condition) >= 2))
dir.create('results', showWarnings = FALSE)
```

### A. DESeq2：估计处理效应并做样本 PCA

将上面的计数矩阵读取、样本表代码和这段连在一起，可保存为 `deseq2.R` 后运行 `Rscript deseq2.R`。

```r
library(DESeq2)
dds <- DESeqDataSetFromMatrix(cts, meta, design = ~ condition)
min_group <- min(table(meta$condition))
dds <- dds[rowSums(counts(dds) >= 10) >= min_group, ]

vsd <- varianceStabilizingTransformation(dds, blind = TRUE)
pdf('results/sample_pca.pdf')
print(plotPCA(vsd, intgroup = 'condition'))
dev.off()

dds <- DESeq(dds)
res <- results(dds, contrast = c('condition', 'treated', 'control'), alpha = 0.05)
write.csv(as.data.frame(res[order(res$padj), ]), 'results/deseq2_treated_vs_control.csv')
```

- **计数和筛选。** 差异检验输入 featureCounts 输出的未归一化整数计数。TPM 和 FPKM 可用于表达量展示。示例保留在至少最小组样本数中计数达到 10 的基因，本例为三个样本。PCA 用方差稳定化后的矩阵。
- **设计和对比。** `~ condition` 对应本例的两组。如果批次与条件可以区分，可用 `~ batch + condition`。配对样本可加入受试个体等配对因素。这里的对比方向是处理相对对照。正的 `log2FoldChange` 代表处理组更高，`+1` 表示约两倍。`padj` 是多重检验校正后的 P 值，可结合效应量解释。[DESeq2 官方教程](https://bioconductor.org/packages/release/bioc/vignettes/DESeq2/inst/doc/DESeq2.html)

### B. edgeR：对同一组样本做准似然检验

使用前面读入的 `cts` 和 `meta`。下面示例使用支持 `normLibSizes` 的 edgeR 版本（4.6 或更新）。

```r
library(edgeR)
design <- model.matrix(~ condition, data = meta)
y <- DGEList(counts = cts)
keep <- filterByExpr(y, design = design)
y <- normLibSizes(y[keep, , keep.lib.sizes = FALSE])
fit <- glmQLFit(y, design, robust = TRUE)
test <- glmQLFTest(fit, coef = 'conditiontreated')
write.csv(topTags(test, n = Inf)$table, 'results/edger_treated_vs_control.csv')
```

`filterByExpr` 按实验设计筛掉信息不足的低表达基因。`normLibSizes` 默认用 TMM 估计样本间的组成校正因子。`glmQLFTest` 做准似然 F 检验，结果里 `logFC` 的方向同上，`FDR` 对应校正后的显著性。DESeq2 示例使用 Wald 检验，edgeR 示例使用准似然 F 检验。比较两者时，应固定输入计数和对比方向，并记录不同的过滤、归一化和检验规则。[edgeR 用户指南](https://bioconductor.org/packages/release/bioc/vignettes/edgeR/inst/doc/edgeRUsersGuide.pdf)

## 7. 读图、做功能富集并整理结果

先看 PCA 中同组重复是否接近，有无批次或个别样本异常，再看差异表里的表达变化方向、幅度和校正后 P 值。还可用 `plotMA(res, ylim = c(-4, 4))` 查看不同表达量区间的效应分布。

### 火山图：同时看表达变化方向和统计显著性

火山图中每个点代表一个基因。横轴是处理组相对对照组的 `log2FoldChange`，右侧表示上调，左侧表示下调。纵轴是 `−log10(校正后 P 值)`，越靠上表示校正后 P 值越小。

![模拟 RNA-seq 火山图。蓝点表示下调，红点表示上调，灰点表示其余基因。](../../assets/sharing/rna-seq-volcano.png)

上图用模拟数据演示读法。两条竖虚线设在 `log2FC = ±1`，横虚线对应 `FDR = 0.05`。本例把同时满足 `FDR < 0.05` 和 `|log2FC| ≥ 1` 的基因标成上调或下调，其余点用灰色表示。可以根据问题调整阈值。

以下代码读取第 6 节导出的 CSV。DESeq2 用 `log2FoldChange` 和 `padj`，edgeR 用 `logFC` 和 `FDR`。代码跳过缺失结果，并为计算纵坐标时的零值设定数值下限。

```r
library(ggplot2)

# DESeq2 输出
tab <- read.csv('results/deseq2_treated_vs_control.csv', row.names = 1)
# 使用 edgeR 时，用下面三行替换上面的读入语句，并去掉注释符
# tab <- read.csv('results/edger_treated_vs_control.csv', row.names = 1)
# tab$log2FoldChange <- tab$logFC
# tab$padj <- tab$FDR

lfc_cutoff <- 1
fdr_cutoff <- 0.05
d <- subset(tab, is.finite(log2FoldChange) & is.finite(padj))
d$neg_log10_fdr <- -log10(pmax(d$padj, .Machine$double.xmin))
d$change <- 'Other'
d$change[d$padj < fdr_cutoff & d$log2FoldChange >= lfc_cutoff] <- 'Up'
d$change[d$padj < fdr_cutoff & d$log2FoldChange <= -lfc_cutoff] <- 'Down'
d$change <- factor(d$change, levels = c('Down', 'Other', 'Up'))

p <- ggplot(d, aes(log2FoldChange, neg_log10_fdr, colour = change)) +
  geom_vline(xintercept = c(-lfc_cutoff, lfc_cutoff), linetype = 'dashed', colour = 'grey55') +
  geom_hline(yintercept = -log10(fdr_cutoff), linetype = 'dashed', colour = 'grey55') +
  geom_point(alpha = 0.7, size = 1.5) +
  scale_colour_manual(values = c(Down = '#276FBF', Other = '#8A939F', Up = '#C44E41')) +
  labs(x = 'log2 fold change (treated / control)',
       y = '-log10(adjusted P value)', colour = NULL) +
  theme_classic(base_size = 12)

ggsave('results/volcano.pdf', p, width = 7, height = 5)
ggsave('results/volcano.png', p, width = 7, height = 5, dpi = 300)

# 想要美观的科研绘图建议另写代码
```

运行后得到 `results/volcano.pdf` 和 `results/volcano.png`。

### 功能富集的前置条件

**先准备一张能与差异表达结果按 `gene_id` 匹配的功能注释表。**

1. **有功能注释时**，使用同一物种和注释版本的配套 `gene_id → GO/KEGG` 表。如果原始 GFF3 已有 `Ontology_term=GO:...`，可从原文件提取。功能记录如果在转录本或 CDS 上，沿 `Parent` 关系归到基因。[GFF3 规范](https://github.com/The-Sequence-Ontology/Specifications/blob/master/gff3.md)
2. **只有结构注释时**，先找配套的功能注释，或用 eggNOG-mapper 等工具给预测蛋白做功能注释，再按原注释的「蛋白 → 转录本 → 基因」关系归回差异表中的 `gene_id`。[eggNOG-mapper](https://pmc.ncbi.nlm.nih.gov/articles/PMC8662613/)
3. **按条目整理基因集**，把同一个 GO 条目或 KEGG 通路下的基因 ID 汇总为 `pathways.gmt`。GMT 每行依次为基因集名称或编号、说明、成员基因 ID，以制表符分隔。运行 GSEA 或 ORA 前，检查 GMT 中的基因 ID 与差异表达结果行名的重叠。如果重叠很少，先核对两边的 ID 类型和注释版本。[GMT 格式](https://docs.gsea-msigdb.org/GSEA/Data_Formats/#gmt-gene-matrix-transposed-file-format-gmt)

### A. GSEA：用全部可排序基因寻找一致趋势

以下代码读取 DESeq2 导出的差异表达表。按带方向的 Wald 统计量排序，保留统计量有效的基因。

```r
res <- read.csv('results/deseq2_treated_vs_control.csv', row.names = 1)
pathways <- fgsea::gmtPathways('pathways.gmt')
ok <- is.finite(res$stat) & !is.na(res$pvalue)
ranks <- sort(setNames(res$stat[ok], rownames(res)[ok]), decreasing = TRUE)
set.seed(42)
enrichment <- fgsea::fgsea(pathways = pathways, stats = ranks,
                          minSize = 15, maxSize = 500)
data.table::fwrite(enrichment[order(enrichment$padj), ],
                   'results/gsea.tsv', sep = '\t', sep2 = c('', ' ', ''))
```

`minSize/maxSize` 限定基因集与排序基因匹配后的大小。正的 `NES` 表示基因集偏向排序靠前的处理组方向，负值偏向对照组方向。`padj` 是基因集层面的多重检验校正值。[fgsea 官方教程](https://bioconductor.org/packages/release/bioc/vignettes/fgsea/inst/doc/fgsea-tutorial.html)

### B. ORA：检验已筛出的基因集中有哪些功能过度出现

以下代码读取同一份 DESeq2 结果和 `pathways.gmt`。以处理组上调基因为例，背景使用其中有机会通过差异筛选且有注释的基因。

```r
res <- read.csv('results/deseq2_treated_vs_control.csv', row.names = 1)
pathways <- fgsea::gmtPathways('pathways.gmt')
term2gene <- data.frame(term = rep(names(pathways), lengths(pathways)),
                        gene = unlist(pathways, use.names = FALSE))
background <- intersect(rownames(res)[!is.na(res$padj)], term2gene$gene)
up <- intersect(rownames(res)[which(res$padj < 0.05 & res$log2FoldChange >= 1)],
                background)
if (length(up) > 0L) {
  ora <- clusterProfiler::enricher(up, universe = background, TERM2GENE = term2gene)
  if (!is.null(ora)) write.csv(as.data.frame(ora), 'results/ora_up.csv')
}
```

GSEA 适合观察许多基因小幅但同向的变化。ORA 取决于差异筛选阈值和背景基因，适合解释已经筛出的上调或下调基因。两种结果偏少时，先核对输入与基因集的 ID 是否匹配。[clusterProfiler 手册](https://bioconductor.org/packages/release/bioc/manuals/clusterProfiler/man/clusterProfiler.pdf)
