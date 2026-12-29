---
title: "生物信息学常用文件格式速查"
description: "用示例说明常见生物信息学文件的字段、坐标、压缩和索引，涵盖序列、比对、注释、变异和矩阵。"
section: sharing
pubDate: 2026-12-08
tags: [生信组学, 文件格式, 生物信息学]
draft: false
---

所示意内容是为了举例而虚构。

| 内容 | 常见文件 |
| --- | --- |
| 序列和测序文件 | FASTA、2bit、FASTQ |
| 基因组索引和序列字典 | FAI、DICT、Bowtie 2、HISAT2、STAR、BWA、Minimap2 的参考索引 |
| 比对文件 | SAM、BAM、PAF |
| 基因结构注释 | GTF、GFF3 |
| 基因组区间、峰和连续信号 | BED、narrowPeak、broadPeak、bedGraph、BigWig |
| 变异和基因型 | VCF、gVCF、BCF、PLINK |
| 表格和矩阵 | CSV、TSV |
| 染色体接触矩阵 | COOL、MCOOL、HIC |

## 1. 序列和测序文件

### FASTA（.fa、.fasta、.fna、.faa）

<strong>每条记录由一行以 `>` 开头的标题和一段序列组成。</strong>标题通常包含序列 ID，例如染色体名称，也可带说明。序列可以换行。下一条 `>` 表示新记录开始。`.fna` 常用于核酸序列，`.faa` 常用于蛋白序列，文件结构仍是 FASTA。核酸序列里的 `N` 表示未确定的碱基，蛋白序列可用 `X` 表示未确定的氨基酸。文件可含一条或多条序列。[NCBI FASTA 格式](https://www.ncbi.nlm.nih.gov/genbank/fastaformat/)

```txt
>Chr1
ACGT....
TGCA....
>contig02 short example
GGCATT
```

### 2bit（.2bit）

UCSC 的二进制 DNA 序列格式。序列中的 A、C、G、T 以每个碱基 2 bit 打包。文件头后有按序列名查找记录的索引，各序列另记 `N` 区段和被屏蔽的区段。[UCSC 2bit 说明](https://genome.ucsc.edu/goldenpath/help/twoBit.html)

### FASTQ（.fq、.fastq、.fastq.gz）

现代短读长文件里的每条记录通常按四行排布。

| 行 | 含义 | 例子 |
| --- | --- | --- |
| 1 | 以 `@` 开头的 read 标识，可带附加信息 | `@read001/1` |
| 2 | 具体序列 | `ACGTTGCA` |
| 3 | 以 `+` 开头的分隔行，可只写一个加号 | `+` |
| 4 | 逐碱基质量字符串，与第 2 行等长 | `II5I5III` |

```txt
@read001/1
ACGTTGCA
+
II5I5III
```

（常见的 Phred+33 编码中，`5` 对应 Q20，估计错误概率为 1%，`I` 对应 Q40，估计错误概率为 0.01%。这些字符在质量行里表示分数。）

## 2. 基因组索引文件

索引文件分几类。FASTA 索引用于定位参考序列里的区段，比对软件的参考索引存放该软件使用的搜索结构，BAM 和 VCF 的索引定位已有记录。它们对应的数据文件不同。

### FASTA 的 FAI

`genome.fa.fai` 是制表符分隔的文本索引。对 FASTA，每个序列一行，共五列。

| 列 | 字段 | 含义 |
| --- | --- | --- |
| 1 | NAME | 序列名，如 `Chr1` |
| 2 | LENGTH | 序列总碱基数 |
| 3 | OFFSET | 首个序列碱基的字节位置，从 0 开始 |
| 4 | LINEBASES | 每行的碱基数，最后一行可以更短 |
| 5 | LINEWIDTH | 每行的字节数，含换行符 |

```txt
Chr1	800000	6	60	61
```

### 参考序列字典（.dict）

`genome.dict` 通常为 SAM 风格的文本字典。每行 `@SQ` 可含名称 `SN`、长度 `LN` 及可选的序列校验值 `M5`。对应上面的 FAI 示例，序列名可写为 `SN:Chr1`，长度可写为 `LN:800000`。FAI 提供文件内的字节位置，DICT 提供序列字典信息。[GATK 参考文件说明](https://gatk.broadinstitute.org/hc/en-us/articles/360035531652-FASTA-Reference-genome-format)

### 比对软件的参考索引

| 软件 | 常见文件名 | 文件组织 |
| --- | --- | --- |
| Bowtie 2 | `genome.1.bt2` 至 `genome.4.bt2`，另有 `genome.rev.1.bt2` 和 `genome.rev.2.bt2` | 同一前缀的一套 6 个二进制文件，大索引用 `.bt2l` |
| HISAT2 | `genome.1.ht2` 至 `genome.8.ht2` | 同一前缀的一套 8 个二进制文件，大索引用 `.ht2l` |
| STAR | `Genome`、`SA`、`SAindex`、`chrName.txt`、`genomeParameters.txt` 等 | 整个目录构成一套索引，包含二进制搜索结构和文本元数据 |
| BWA（经典版） | `genome.fa.amb`、`genome.fa.ann`、`genome.fa.bwt`、`genome.fa.pac`、`genome.fa.sa` | 同一前缀下包含含糊碱基区段、参考序列字典、打包序列和搜索结构 |
| Minimap2 | `genome.mmi` | 通常为单个二进制文件，保存 minimizer 搜索索引 |

[Bowtie 2 手册](https://bowtie-bio.sourceforge.net/bowtie2/manual.shtml) · [HISAT2 手册](https://daehwankimlab.github.io/hisat2/manual/) · [STAR 手册](https://github.com/alexdobin/STAR/blob/master/doc/STARmanual.pdf) · [BWA 索引文件](https://github.com/lh3/bwa/blob/master/bwakit/run-bwamem) · [Minimap2 手册](https://github.com/lh3/minimap2/blob/master/minimap2.1)

## 3. 比对文件

### SAM（.sam）

SAM 由头部和制表符分隔的比对记录组成。`@HD` 声明版本和排序方式。`@SQ` 记录参考序列名 `SN` 及长度 `LN`。`@RG` 记录读组，`@PG` 记录软件信息。每条记录固定有 11 个基础字段，后面可有 `TAG:TYPE:VALUE` 形式的标签，如 `NM:i:0`。

下面两行比对记录是一对双端 reads。第一行对应 R1，第二行对应 R2。它们的 `QNAME` 相同，位置和方向各自记录。

```txt
@HD	VN:1.6	SO:unsorted
@SQ	SN:Chr1	LN:1000
read001	99	Chr1	101	60	4M6N4M	=	151	58	ACGTTGCA	II5I5III	NM:i:0
read001	147	Chr1	151	60	4M1I4M	=	101	-58	ACGTTACGA	IIIIIIIII	NM:i:1
```

| 列 | 字段 | 怎么读 |
| --- | --- | --- |
| 1 | QNAME | 读段组的名称。同一对的两行都叫 `read001` |
| 2 | FLAG | 用一个数字合并记录状态。这里 `99` 是正向比对的 R1，`147` 是反向比对的 R2 |
| 3 | RNAME | 本端比到的参考序列。两端都比到 `Chr1` |
| 4 | POS | 本端比对最靠左的参考坐标，从 1 起数。R1 是 `101`，R2 是 `151` |
| 5 | MAPQ | 比对位置的质量分数。`255` 表示该值不可用 |
| 6 | CIGAR | 从左到右描述 read 怎么对齐到参考，例如 `4M1I4M` |
| 7 | RNEXT | 另一端比到的参考序列。这里两行的 `=` 都表示和本端的 `Chr1` 相同 |
| 8 | PNEXT | 另一端的比对起点，等于另一行的 `POS`。R1 指向 `151`，R2 指向 `101` |
| 9 | TLEN | 双端在参考序列上跨过的长度，包含两端之间的区段。位置靠左的记录写正值，靠右的写负值 |
| 10 | SEQ | SAM 记录里的 read 序列。R2 在本例中按反向互补后的方向记录 |
| 11 | QUAL | `SEQ` 每个碱基对应的质量字符，顺序与 `SEQ` 一致 |

<strong>第 7–9 列连起来看。</strong> 两端都在 `Chr1` 上，所以第 7 列写 `=`。第 8 列互相指向对方的起点。R1 最左比到第 101 位，R2 最右比到第 158 位，整个片段在参考上跨 `158 - 101 + 1 = 58` 个位置。因此 R1 的第 9 列是 `58`，R2 是 `-58`。

### CIGAR 怎么读

每组数字说明连续多少个碱基位置或 read 碱基发生某种操作，字母说明是哪种操作。读 `4M1I4M` 时，看参考这一行在什么地方需要留空。

```txt
REF  A C G T - A C G A
R2   A C G T T A C G A
```

- <strong>`4M`</strong> 表示先把 read 的 4 个碱基与参考的 4 个位置逐个对齐。`M` 可以包含相同碱基，也可以包含错配。若 CIGAR 使用 `=` 和 `X`，则分别明确表示相同和错配。
- <strong>`1I`</strong> 表示 read 在这里比参考多了 1 个碱基。图里多出的 `T` 对应参考一行的空位，所以 read 前进 1 个碱基，参考坐标停在原处。
- 最后的 <strong>`4M`</strong> 表示后 4 个碱基继续与参考逐个对齐。合计用了 read 的 9 个碱基，对应参考的 8 个位置。

如果在同样的对齐示意中，空位出现在 read 一行，对应的操作是 <strong>`D`</strong>，表示 read 相比参考少了一段。<strong>`N`</strong> 表示跨过一段参考序列，例如 `4M6N4M` 在第 101 位开始，先对齐 101–104，跳过 105–110，再对齐 111–114。<strong>`S`</strong> 表示有一段 read 未参与对齐，但那段序列仍保存在 `SEQ`。

末尾可附加字段，比如 `NM:i:1` 中的 `i` 表示整数，`1` 在本例中对应 R2 多出的 1 个碱基。[SAM/BAM 规范](https://samtools.github.io/hts-specs/SAMv1.pdf) · [SAM 可选标签规范](https://samtools.github.io/hts-specs/SAMtags.pdf)

### BAM（.bam）

BAM 用 BGZF 分块压缩存储 SAM 同一类比对记录，含参考序列字典和二进制编码的记录字段，也可以保留未比对记录。标有反向比对的记录中，存储的序列按反向互补表示，质量顺序随之反转。`.bam` 扩展名本身不表示文件已经按坐标排序，排序方式与索引是独立信息。[SAM/BAM 规范](https://samtools.github.io/hts-specs/SAMv1.pdf)

### PAF（.paf）

PAF 以制表符分隔的文本概括两条序列之间的一段比对。前 12 列记录查询序列名和长度、查询起止、链方向、目标序列名和长度、目标起止、匹配碱基数、比对块长度、比对质量。两边的区间都是 0 基、右端不包含。一些文件在末尾追加 `cg:Z:` 等标签保存更细的对齐信息。

```txt
contigA	80	0	80	+	Chr1	1000	100	180	78	80	60
```

这里 `contigA` 的 80 bp 区间对应 `Chr1` 的 `[100,180)`，记录了 78 个匹配碱基。[Minimap2 PAF 字段](https://github.com/lh3/minimap2/blob/master/minimap2.1)

## 4. 基因结构注释与组装描述

GFF 是一组注释格式，扩展名 `.gff` 可能用于不同版本。看文件头和第 9 列来辨认。GFF3 常以 `##gff-version 3` 开头，并用 `ID=` 与 `Parent=` 表达层级。GTF 常见的属性样式是 `gene_id "gene01"; transcript_id "tx01";`。

| 列 | GTF 与 GFF3 的含义 |
| --- | --- |
| 1 | 参考序列名，如染色体或 scaffold |
| 2 | 注释来源，如数据库、机构或程序 |
| 3 | 特征类型，如 `gene`、`transcript` / `mRNA`、`exon`、`CDS` |
| 4、5 | 起点和终点。1 基，首尾都包含，起点永远不大于终点 |
| 6 | 可选的数值分数，缺省常用 `.` |
| 7 | 链方向。`+` 为正链，`-` 为负链，`.` 为未指定或不适用 |
| 8 | GTF 常称 frame，GFF3 称 phase。CDS 用 `0`、`1` 或 `2`，普通外显子用 `.` |
| 9 | 特征身份、归属关系和其他属性，两种格式在这里写法不同 |

### GTF 示例

这个基因有两个转录本。两者的第一个和最后一个外显子相同，中间外显子不同。共享外显子在 GTF 示例里按两个 `transcript_id` 各写一次。此处采用 GTF 2.2 的 CDS 约定，终止密码子由 `stop_codon` 单独记录。[GTF 2.2 字段约定](https://sources.debian.org/data/main/g/genometools/1.5.10%2Bds-3/doc/notes/GTF22.html)

```txt
Chr1	demo	gene	101	550	.	+	.	gene_id "gene01"; gene_name "Demo1";
Chr1	demo	transcript	101	550	.	+	.	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	exon	101	180	.	+	.	gene_id "gene01"; transcript_id "tx01"; exon_number "1";
Chr1	demo	exon	301	378	.	+	.	gene_id "gene01"; transcript_id "tx01"; exon_number "2";
Chr1	demo	exon	501	550	.	+	.	gene_id "gene01"; transcript_id "tx01"; exon_number "3";
Chr1	demo	start_codon	120	122	.	+	0	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	CDS	120	180	.	+	0	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	CDS	301	378	.	+	2	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	CDS	501	529	.	+	2	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	stop_codon	530	532	.	+	0	gene_id "gene01"; transcript_id "tx01";
Chr1	demo	transcript	101	550	.	+	.	gene_id "gene01"; transcript_id "tx02";
Chr1	demo	exon	101	180	.	+	.	gene_id "gene01"; transcript_id "tx02"; exon_number "1";
Chr1	demo	exon	321	380	.	+	.	gene_id "gene01"; transcript_id "tx02"; exon_number "2";
Chr1	demo	exon	501	550	.	+	.	gene_id "gene01"; transcript_id "tx02"; exon_number "3";
Chr1	demo	start_codon	120	122	.	+	0	gene_id "gene01"; transcript_id "tx02";
Chr1	demo	CDS	120	180	.	+	0	gene_id "gene01"; transcript_id "tx02";
Chr1	demo	CDS	321	380	.	+	2	gene_id "gene01"; transcript_id "tx02";
Chr1	demo	CDS	501	529	.	+	2	gene_id "gene01"; transcript_id "tx02";
Chr1	demo	stop_codon	530	532	.	+	0	gene_id "gene01"; transcript_id "tx02";
```

### GFF3 示例

```txt
##gff-version 3
##sequence-region Chr1 1 1000
Chr1	demo	gene	101	550	.	+	.	ID=gene01;Name=Demo1
Chr1	demo	mRNA	101	550	.	+	.	ID=tx01;Parent=gene01
Chr1	demo	mRNA	101	550	.	+	.	ID=tx02;Parent=gene01
Chr1	demo	exon	101	180	.	+	.	ID=exonA;Parent=tx01,tx02
Chr1	demo	exon	301	378	.	+	.	ID=exonB;Parent=tx01
Chr1	demo	exon	321	380	.	+	.	ID=exonC;Parent=tx02
Chr1	demo	exon	501	550	.	+	.	ID=exonD;Parent=tx01,tx02
Chr1	demo	CDS	120	180	.	+	0	ID=cds01;Parent=tx01
Chr1	demo	CDS	301	378	.	+	2	ID=cds01;Parent=tx01
Chr1	demo	CDS	501	532	.	+	2	ID=cds01;Parent=tx01
Chr1	demo	CDS	120	180	.	+	0	ID=cds02;Parent=tx02
Chr1	demo	CDS	321	380	.	+	2	ID=cds02;Parent=tx02
Chr1	demo	CDS	501	532	.	+	2	ID=cds02;Parent=tx02
```

## 5. 基因组区间、峰和连续信号

### BED（.bed）

BED3 的前三列依次为染色体、起点、终点。BED6 再加名称、分数、链方向。更完整的 BED12 还可表示一个条目里的多个块。BED 使用 0 基、<strong>左闭右开</strong>坐标，长度等于终点减起点。

```txt
Chr1	100	180	exonA	0	+
```

### narrowPeak 和 broadPeak

两者都沿用 BED6 前六列。第 7 列是信号值，第 8、9 列分别为 P 值、Q 值的 `-log10` 表示。narrowPeak 多一列，保存峰顶相对起点的 0 基偏移，无法指定时为 `-1`。第 5 列是用于显示的分数，取值 0–1000。

```txt
Chr1	100	180	peak01	500	.	9.2	8.0	6.0	35
```

上述 narrowPeak 行的峰顶在 0 基位置 135，也就是第 136 个碱基。下面是 9 列的 broadPeak 行，宽区间本身就是记录内容。[UCSC 峰文件说明](https://genome.ucsc.edu/FAQ/FAQformat.html)

```txt
Chr1	100	400	domain01	340	.	7.0	6.0	4.5
```

### bedGraph 和 BigWig

bedGraph 每行四列，前三列是 BED 坐标，第 4 列为覆盖度、信号或其他有明确单位的数值。相邻两个区段可以有不同的数值，没写出的区间没有对应记录。BigWig（`.bw`、`.bigWig`）以二进制组织这些坐标和数值，自带按区域读取的索引。单个数值代表什么需要看该轨道的说明。

```txt
Chr1	100	125	2.1
Chr1	125	150	4.8
```

[UCSC bedGraph 说明](https://genome.ucsc.edu/goldenpath/help/bedgraph.html) · [UCSC BigWig 说明](https://genome.ucsc.edu/goldenPath/help/bigWig.html)

## 6. 变异和基因型

### VCF（.vcf、.vcf.gz）

VCF 是制表符分隔的文本。`##` 行声明版本、序列、字段等元数据。`#CHROM` 行之后为变异记录。前八列是固定信息。含样本数据时，再有一列 `FORMAT` 和一个或多个样本列。

| 字段 | 含义 |
| --- | --- |
| CHROM、POS | 参考序列名与 1 基位置 |
| ID | 记录标识符，未知或未提供常写 `.` |
| REF、ALT | 参考等位基因和替代等位基因，多种 ALT 用逗号分开 |
| QUAL、FILTER | 本条记录的质量分数和过滤状态。`PASS` 表示通过已应用的过滤 |
| INFO | 记录级属性，常见为分号分隔的键或键值对 |
| FORMAT、样本列 | 例如 `GT:DP` 声明基因型和样本深度，样本值按对应顺序排列 |

```txt
##fileformat=VCFv4.3
##contig=<ID=Chr1,length=1000>
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read depth">
#CHROM	POS	ID	REF	ALT	QUAL	FILTER	INFO	FORMAT	Sample1	Sample2
Chr1	103	.	G	A	50	PASS	.	GT:DP	0/1:24	1/1:31
```

`GT` 中 `0` 指 REF，`1` 指第一个 ALT。`0/1` 未定相，`0|1` 表示已定相。SNP 的单碱基区间可由 `POS` 判定。插入、缺失和结构变异的表示还涉及锚定碱基、等位基因长度或 `END` 等字段。[VCF 规范](https://samtools.github.io/hts-specs/VCFv4.3.pdf)

### gVCF 和 BCF

- <strong>gVCF（.g.vcf、.g.vcf.gz）。</strong> 建立在 VCF 记录结构上，常用区块概括连续的参考置信区间。一些实现中，`ALT=<NON_REF>` 配合 `INFO/END` 标记一个区块，表示对可能非参考等位基因的置信信息。各工具对区块和质量字段的约定可不同。[GATK gVCF 说明](https://gatk.broadinstitute.org/hc/en-us/articles/360035531812-GVCF-Genomic-Variant-Call-Format)
- <strong>BCF（.bcf）。</strong> VCF 信息的二进制表示，字段按类型编码。仍包含变异位点、等位基因及样本数据等信息。坐标排序的 BCF 常配 `.csi` 区域索引。[VCF/BCF 规范](https://samtools.github.io/hts-specs/)

### PLINK 成套文件

PLINK 1 常用 `.bed + .bim + .fam`，依次保存二进制基因型、变异信息和样本信息。这里的 `.bed` 是 PLINK 的二进制文件，与前面介绍的基因组区间 BED 同名。PLINK 2 常对应 `.pgen + .pvar + .psam`。这些文件依赖相同的样本和变异顺序来对应矩阵中的记录。[PLINK 文件格式](https://www.cog-genomics.org/plink/2.0/formats)

## 7. 表格、矩阵和基因集

### CSV 和 TSV

CSV 用逗号分列，TSV 用 Tab 分列。表头和字段含义由文件约定，扩展名不指定内容。CSV 字段内出现逗号时可用双引号包住整个字段，字段内部的双引号写两次。下面的 `"组别 A, 重复 1"` 是一个字段。[CSV 约定](https://www.rfc-editor.org/rfc/rfc4180)

```txt
sample_id,condition,note
C1,control,"组别 A, 重复 1"
C2,control,"组别 A, 重复 2"
```

TSV 适合存规则的列式表格。下面首列为基因 ID，其余列为样本名，对应的单元格是数值。它是否表示计数、TPM 或其他量，需要由表格说明识别。

```txt
gene_id	C1	C2
gene01	18	25
gene02	0	4
```

## 8. 染色体接触矩阵

- <strong>COOL 和 MCOOL（.cool、.mcool）。</strong> COOL 是 HDF5 格式。`chroms` 存染色体信息，`bins` 存分箱的区间，`pixels` 用 `bin1_id`、`bin2_id` 和 `count` 等字段记录一对区间的接触数。MCOOL 通常把多个分辨率放在同一个文件的 `/resolutions/` 下。[Cooler 文件规范](https://cooler.readthedocs.io/en/latest/schema.html)
- <strong>HIC（.hic）。</strong> 另一种染色体接触矩阵二进制格式。文件含染色体字典、可用的分辨率、矩阵块及其定位信息，也可含归一化向量等附加数据。分辨率表示相邻区间分箱的尺度。[HIC 文件规范](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV8.md)
