---
title: "ChIP-seq 分析流程"
description: "以拟南芥双端数据为例，介绍 ChIP-seq 的质控、比对、峰识别、重复检查、峰注释和差异结合。"
section: sharing
pubDate: 2026-12-09
tags: [生信组学, ChIP-seq, 表观基因组, 生物信息学]
draft: false
---

ChIP-seq 用来定位转录因子结合或组蛋白修饰富集的基因组区域。这里以拟南芥（Arabidopsis thaliana）Col-0 幼苗的双端短读长数据为例。用光响应转录因子 HY5 演示窄峰，用组蛋白修饰 H3K27me3 演示宽峰。

<strong>流程速览</strong>　FASTQ → 质控与修剪 → 基因组比对 → 双端片段过滤与去重 → 峰识别 → 重复一致性与信号轨道 → 峰注释与差异结合。

如果手头是 NCBI SRA 的 Run，下载和转换见 [RNA-seq 分析流程](/sharing/rna-seq/#2-将-ncbi-run-转为压缩-fastq) 第 2 节「将 NCBI Run 转为压缩 FASTQ」。本篇从双端 `.fastq.gz` 开始。

## 1. 准备样本、Input 和参考文件

- <strong>IP 和 Input。</strong> IP 是对目标蛋白或修饰做免疫沉淀后的文库。Input 是免疫沉淀前留取的染色质对照，用于估计片段化、可比对性等造成的背景。示例中每个 IP 都有对应的 Input，优先按样本来源和实验批次匹配。
- <strong>生物学重复。</strong> 样本表用 HY5 举例。假设在相同生长条件下，对 Col-0 幼苗设置补充蓝光组（`treated`）和对照组（`control`），同一时间取样，每组各三个独立生物学重复。每个 HY5 IP 单独调用峰，并用与它配对的 Input 估计背景。只想跑单样本流程时，可以留下一个 IP 和对应 Input，跳过重复一致性和差异结合分析。
- <strong>参考文件。</strong> 准备拟南芥 TAIR10 参考基因组 `genome.fa` 和同坐标版本的 `genome.gtf`，例如 TAIR10 配 Araport11 注释。核对 FASTA 与注释的染色体名称。本例保留叶绿体和线粒体序列参与比对，后续只分析 5 条核染色体上的片段。[Ensembl Plants 拟南芥参考与注释](https://jun2026-plants.ensembl.org/Arabidopsis_thaliana/Info/Annotation/)
- <strong>文件命名。</strong> 把双端测序文件放在 `fastq/` 目录。以样本表中 `C1` 为例，IP 文库的文件是 `C1_R1.fastq.gz` 和 `C1_R2.fastq.gz`。与它配对的 Input 对照文库叫 `C1_Input`，文件是 `C1_Input_R1.fastq.gz` 和 `C1_Input_R2.fastq.gz`。`R1` 和 `R2` 分别表示同一文库的第一端和第二端读段，`.fastq.gz` 表示 gzip 压缩的 FASTQ 文件。文件名前缀须与 `pairs.csv` 中的文库名完全一致，包括大小写。下面的 Bash 命令在同一项目目录执行。

新建 `pairs.csv`，一行表示一个 IP 及其 Input。`replicate` 表示该组内的生物学重复编号。

```txt
ip,input,condition,replicate
C1,C1_Input,control,1
C2,C2_Input,control,2
C3,C3_Input,control,3
T1,T1_Input,treated,1
T2,T2_Input,treated,2
T3,T3_Input,treated,3
```

## 2. 用 fastp 做质控和修剪

IP 和 Input 用同一套参数。汇总报告中比较测序质量、接头含量和保留的 reads 数。

运行下面的命令会从 `pairs.csv` 的 `ip` 和 `input` 两列提取文库名，去重后生成 `libraries.txt`。这个文件每行一个文库名，例如 `C1` 或 `C1_Input`。第 2 节的质控和第 3 节的比对都按这份清单逐个处理文库。

```bash
set -euo pipefail
mkdir -p clean qc index work bam peaks tracks results

# 从样本表提取需要处理的 IP 和 Input，写入library.txt
awk -F',' 'NR > 1 {print $1; print $2}' pairs.csv | sort -u > libraries.txt

while IFS= read -r s; do
  fastp -i "fastq/${s}_R1.fastq.gz" -I "fastq/${s}_R2.fastq.gz" \
    -o "clean/${s}_R1.fastq.gz" -O "clean/${s}_R2.fastq.gz" \
    --detect_adapter_for_pe --length_required 30 -w 8 \
    -h "qc/$s.fastp.html" -j "qc/$s.fastp.json"
done < libraries.txt
```

`-i/-I` 输入 R1/R2，`-o/-O` 输出修剪后的 R1/R2。`--detect_adapter_for_pe` 开启双端接头自动检测，`--length_required 30` 设置修剪后的最短 read 长度，`-w 8` 指定 8 个线程。`-h/-j` 分别保存 HTML 和 JSON 报告。[fastp 文档](https://github.com/OpenGene/fastp)

## 3. 用 bowtie 2 建索引和比对，再用 samtools 过滤和去重

BAM 后续要交给 MACS3 的双端模式。过滤时检查两端的比对质量，避免只保留片段的一端。参考索引建一次，之后循环处理全部文库。示例提取名为 `1` 至 `5`、`Chr1` 至 `Chr5` 或 `chr1` 至 `chr5` 的核染色体，生成核染色体 BED。若 FASTA 使用其他命名，先按 `genome.fa.fai` 的第一列调整匹配规则。

```bash
samtools faidx genome.fa
awk 'BEGIN {OFS="\t"} $1 ~ /^(Chr|chr)?[1-5]$/ {print $1, 0, $2}' \
  genome.fa.fai > index/nuclear.bed
test "$(wc -l < index/nuclear.bed)" -eq 5
bowtie2-build genome.fa index/genome

while IFS= read -r s; do
  bowtie2 --very-sensitive --no-mixed --no-discordant -X 1000 -p 8 \
    -x index/genome -1 "clean/${s}_R1.fastq.gz" -2 "clean/${s}_R2.fastq.gz" \
    2> "qc/$s.bowtie2.log" \
    | samtools sort -n -o "work/$s.name.bam" -

  samtools fixmate -m "work/$s.name.bam" "work/$s.fixmate.bam"
  samtools view -u -L index/nuclear.bed -f PROPER_PAIR -F UNMAP,MUNMAP,SECONDARY,QCFAIL,SUPPLEMENTARY \
    -e 'mapq >= 30 && [MQ] >= 30' "work/$s.fixmate.bam" \
    | samtools sort -o "work/$s.pos.bam" -

  samtools markdup -r -s "work/$s.pos.bam" "bam/$s.clean.bam" \
    2> "qc/$s.markdup.log"
  samtools index "bam/$s.clean.bam"
  samtools flagstat "bam/$s.clean.bam" > "qc/$s.flagstat.txt"
  samtools view -c -f READ1 "bam/$s.clean.bam" > "qc/$s.fragments.txt"
done < libraries.txt

multiqc qc -o qc/multiqc
```

- <strong>比对。</strong> `--very-sensitive` 增加搜索强度。`--no-mixed` 关闭单端回退，`--no-discordant` 关闭不符合配对约束的比对，`-X 1000` 是本例允许的最大片段长度，可按文库调整。[Bowtie 2 手册](https://bowtie-bio.sourceforge.net/bowtie2/manual.shtml)
- <strong>过滤。</strong> `sort -n` 按 read 名排序，让 `fixmate` 修正配对信息并写入 mate 的比对质量 `MQ`。`-m` 额外生成去重所需的 mate score。`-L index/nuclear.bed` 保留核染色体比对。`-f PROPER_PAIR` 保留正确配对记录，`-F` 排除列出的标志类型。`-e` 同时检查本端和另一端，示例阈值为 MAPQ ≥ 30。[SAMtools fixmate](https://www.htslib.org/doc/samtools-fixmate.html) · [SAMtools view](https://www.htslib.org/doc/samtools-view.html)
- <strong>去重与检查。</strong> 将过滤结果按坐标排序后，`markdup -r` 去除重复，`-s` 输出统计。比对率看 Bowtie 2 日志，去重后有效片段数看 `fragments.txt`，用 `READ1` 每对只计一次。对照 Input、重复间测序深度、比对率和重复率，定位异常样本。[SAMtools markdup](https://www.htslib.org/doc/samtools-markdup.html)

## 4. 用 MACS3 识别窄峰或宽峰

### A. 窄峰示例（HY5）

每个 IP 分开分析。`-t` 输入 IP，`-c` 输入对应 Input。`-f BAMPE` 按双端实测片段计算覆盖，`-g` 指定有效基因组大小。本例假定测序读长为 150 bp，把 deepTools 给出的 TAIR10 可唯一比对长度估计 `118504138` bp 用作示例值。更换物种、参考组装或读长时，按对应的可比对范围重新选值。[deepTools 有效基因组大小表](https://deeptools.readthedocs.io/en/3.5.5/content/feature/effectiveGenomeSize.html)`-q 0.01` 设定本例的 q 值阈值。上游已经去重，`--keep-dup all` 保留其余片段。`-n` 指定输出前缀，`--outdir` 指定输出目录。

```bash
while IFS=, read -r ip input condition replicate; do
  macs3 callpeak -t "bam/$ip.clean.bam" -c "bam/$input.clean.bam" \
    -f BAMPE -g 118504138 -q 0.01 --keep-dup all -n "$ip" --outdir peaks
done < <(tail -n +2 pairs.csv)
```

主要输出是 `*_peaks.narrowPeak`，记录峰坐标、富集信息和峰顶相对位置。转录因子常呈窄峰，H3K4me3 也可按实际信号采用窄峰策略。

### B. 宽峰示例（H3K27me3）

将拟南芥 H3K27me3 的 IP 和匹配 Input 按第 2、3 节处理，再替换下面的样本名。`--broad` 开启宽峰模式。`-q 0.01` 用于较强的富集区域，`--broad-cutoff 0.1` 用于较弱的富集区域，MACS3 据此划定较宽的富集范围。

```bash
macs3 callpeak -t bam/H3K27me3_rep1.clean.bam -c bam/H3K27me3_Input1.clean.bam \
  -f BAMPE -g 118504138 -q 0.01 --keep-dup all --broad --broad-cutoff 0.1 \
  -n H3K27me3_rep1 --outdir peaks
```

宽峰结果查看 `*_peaks.broadPeak`。想比较两组时，同一靶标的所有重复采用一致的峰调用方式。[MACS3 callpeak 手册](https://macs3-project.github.io/MACS/docs/callpeak.html)

### 过滤异常富集区

黑名单列出容易产生异常富集信号的区间。若手头有经过验证、坐标和染色体命名都匹配本次参考的 `tair10.blacklist.bed`，可去除与这些区间重叠的峰。以下以窄峰为例，宽峰对应替换文件后缀。

```bash
while IFS=, read -r ip input condition replicate; do
  if [[ -s tair10.blacklist.bed ]]; then
    bedtools intersect -v -a "peaks/${ip}_peaks.narrowPeak" \
      -b tair10.blacklist.bed > "peaks/$ip.clean.narrowPeak"
  else
    cp "peaks/${ip}_peaks.narrowPeak" "peaks/$ip.clean.narrowPeak"
  fi
done < <(tail -n +2 pairs.csv)
```

`-a` 指定待过滤的峰，`-b` 指定黑名单，`-v` 输出与黑名单无重叠的峰。没有匹配的黑名单时，示例用 MACS3 原始峰继续分析，并沿用第 5、6 节读取的文件名。[bedtools intersect](https://bedtools.readthedocs.io/en/latest/content/tools/intersect.html)

## 5. 检查重复并生成信号轨道

<strong>FRiP</strong> 是落在峰内的有效片段比例。下面以用于下游分析的 C1 窄峰为例，分别数全部有效片段和与任一峰重叠的片段。`-u` 保证一个片段即使碰到多个峰也只计一次。

```bash
macs3 filterdup -i bam/C1.clean.bam -f BAMPE --keep-dup all \
  -o qc/C1.fragments.bed
total=$(wc -l < qc/C1.fragments.bed)
in_peaks=$(bedtools intersect -u -a qc/C1.fragments.bed \
  -b peaks/C1.clean.narrowPeak | wc -l)
awk -v hit="$in_peaks" -v total="$total" 'BEGIN {
  if (total == 0) exit 1
  printf "FRiP\t%.4f\n", hit / total
}'
```

比较 FRiP 时使用一致的峰和片段统计口径。窄峰可对同一条件的重复用 IDR 检查峰排名的可重复性，输入是分别调用的、以同一指标排序的较宽松候选峰。宽峰可结合区域重叠、信号相关性及浏览器轨道判断重复是否一致。[MACS3 filterdup](https://macs3-project.github.io/MACS/docs/filterdup.html) · [IDR 文档](https://github.com/nboley/idr) · [ENCODE ChIP-seq 工作流](https://github.com/ENCODE-DCC/chip-seq-pipeline2)

用 deepTools 生成 IP 相对 Input 的信号轨道，在 IGV 中加载同版本基因组、BigWig 和峰文件。查看重复在同一位置是否都有富集，并用相同纵轴范围比较。

```bash
bamCompare -b1 bam/C1.clean.bam -b2 bam/C1_Input.clean.bam \
  --operation log2 --scaleFactorsMethod readCount --pseudocount 1 \
  --binSize 25 --extendReads --samFlagInclude 64 -p 8 \
  -o tracks/C1.log2_IP_Input.bw
```

`-b1/-b2` 分别是 IP 和 Input。`--binSize 25` 按 25 bp 汇总覆盖，`--extendReads` 使用双端片段跨度，`--samFlagInclude 64` 只从每对读段的第一端构建覆盖。按文库深度缩放后加上伪计数，再算 IP/Input 的 log2 比值。[deepTools bamCompare](https://deeptools.readthedocs.io/en/stable/content/tools/bamCompare.html)

## 6. 做峰注释和差异结合分析

### A. 峰注释

用同版本 GTF 建立转录本注释，再按峰与基因结构的位置关系进行标注。示例将转录起始位点 TSS 上下游 3 kb 用于启动子注释。

```r
#R-ChIPseeker
txdb <- txdbmaker::makeTxDbFromGFF('genome.gtf')
anno <- ChIPseeker::annotatePeak(
  'peaks/C1.clean.narrowPeak',
  TxDb = txdb, tssRegion = c(-3000, 3000)
)
write.csv(as.data.frame(anno), 'results/C1.peak_annotation.csv', row.names = FALSE)
```

常用输出包括峰所属的基因组区域、最近基因 ID 及到 TSS 的距离。[ChIPseeker 教程](https://bioconductor.org/packages/release/bioc/vignettes/ChIPseeker/inst/doc/ChIPseeker.html)

### B. 差异结合

比较同一靶标在处理组和对照组的占据变化时，先定义共同的待检验区域，再从各重复的 BAM 中对同一批区域计数。下面以六个 HY5 IP 的窄峰为例，用 DiffBind 建立共同峰集并检验处理效应。

```r
#R
pairs <- read.csv('pairs.csv')
samples <- data.frame(
  SampleID = pairs$ip, Condition = pairs$condition,
  Replicate = pairs$replicate,
  bamReads = file.path('bam', paste0(pairs$ip, '.clean.bam')),
  ControlID = pairs$input,
  bamControl = file.path('bam', paste0(pairs$input, '.clean.bam')),
  Peaks = file.path('peaks', paste0(pairs$ip, '.clean.narrowPeak')),
  PeakCaller = 'narrow'
)
db <- DiffBind::dba(sampleSheet = samples)
db <- DiffBind::dba.count(db, minOverlap = 2, summits = FALSE, bSubControl = FALSE)
db <- DiffBind::dba.normalize(db)
db <- DiffBind::dba.contrast(
  db, design = '~Condition', contrast = c('Condition', 'treated', 'control')
)
db <- DiffBind::dba.analyze(
  db, method = DiffBind::DBA_DESEQ2, bBlacklist = FALSE, bGreylist = FALSE
)
res <- DiffBind::dba.report(db, method = DiffBind::DBA_DESEQ2, th = 0.05)
write.csv(as.data.frame(res), 'results/differential_binding.csv', row.names = FALSE)
```

`minOverlap = 2` 要求候选区域至少由两个峰集支持。`summits = FALSE` 保留共同峰区间边界。这里在 MACS3 峰识别阶段用 Input 估计背景，差异结合阶段用 `bSubControl = FALSE` 保留 IP 计数，沿用第 4 节的峰过滤结果。`th = 0.05` 以 FDR 过滤报告，结合效应大小和重复间一致性解读。若预期全基因组信号整体变化，归一化应结合实验设计评估，例如是否已有可用的 spike-in 对照。[DiffBind 用户指南](https://bioconductor.org/packages/release/bioc/vignettes/DiffBind/inst/doc/DiffBind.pdf)
