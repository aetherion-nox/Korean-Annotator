# 韩语标注器 · Korean Annotator

**简体中文** · [繁體中文](README.zh-TW.md) · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

给韩语原文做**汉字词标注**和外来语词源标注：例如给 경제 标上 經濟，给 커피 标上 coffee。适合韩语学习、原文阅读，以及想看懂韩文汉字混用（국한문혼용）的读者。网页、EPUB 和 SRT 是三个独立的 Chrome / Edge 扩展，只装你需要的那个。

## 和词典弹窗有什么区别？

不用逐词点开查询：标注直接跟着原文走。遇到同形词时，可用词典和上下文判断，不把每段谚文都机械转成汉字。纯本地标注不需要 API，模型复核可选。

## 选择扩展

- **[网页版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/web-v2.0.2)**： 可调整标注样式，并分别设置汉字词上方的谚文、外来语上方的原词是始终显示、悬停或轻点时显示，还是隐藏。
- **[EPUB 版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/epub-v2.0.0)**：打开韩语 EPUB，按章节标注并导出新的 EPUB，保留原有章节结构。
- **[SRT 字幕版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/srt-v2.0.0)**：导入 `.srt` 并导出标注字幕。保留原时间轴和其他语言行；可用辅助字幕帮助判断人名等歧义。

## 安装和升级

1. 点上面的版本链接，下载对应的 ZIP 并解压。
2. 打开 Chrome 或 Edge 的扩展管理页，启用「开发者模式」，选择「加载已解压的扩展程序」，再选包含 `manifest.json` 的文件夹。
3. 从旧版升级时先备份，使用原来的扩展文件夹替换文件，再点「重新加载」。另选文件夹加载可能会改变扩展 ID，读不到原配置和词典。

## 开始使用

在扩展设置里导入词典。可从网页版下载 `hanja_dict.zip`，解压后导入 DB 文件。结果默认可用本地规则生成，不需要 API；如果启用模型审核，待审核的文本可能会发送给你选择的服务。

## 致谢

感谢 Kiwi、Pyodide 和 fflate 项目，以及韩国国立国语院编纂的《韩国语基础词典》。预制词典的文本数据遵循 [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)。
