# 韓語標註器 · Korean Annotator

[简体中文](README.md) · **繁體中文** · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

在韓語原文中標註**漢字詞**與外來語詞源，例如給 경제 標上 經濟、給 커피 標上 coffee。適合學韓語、讀原文，或練習讀韓文漢字混用（국한문혼용）。網頁、EPUB 和 SRT 是三個獨立的 Chrome / Edge 擴充功能，只需安裝你要用的版本。

## 和彈出式詞典有什麼不同？

標註直接顯示在原文裡，不必逐詞點開查詢。遇到同形詞時，可依詞典與上下文判斷，而不是把所有諺文一律轉成漢字。本機標註不用 API，也可選擇開啟模型複核。

## 選擇擴充功能

- **[網頁版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/web-v2.0.2)**： 可分別設定漢字詞上方的諺文及外來語上方的原詞一律顯示、滑鼠移入或輕點時顯示，或隱藏。
- **[EPUB 版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/epub-v2.0.0)**：開啟韓語 EPUB，逐章標註並匯出新的 EPUB，保留原有章節結構。
- **[SRT 字幕版](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/srt-v2.0.0)**：匯入 `.srt` 並匯出標註字幕。保留原時間軸與其他語言行；可用輔助字幕協助判斷人名等歧義。

## 安裝與升級

1. 從上方連結下載對應的 ZIP 並解壓縮。
2. 在 Chrome 或 Edge 的擴充功能管理頁開啟「開發人員模式」，選擇「載入未封裝項目」，再選取含有 `manifest.json` 的資料夾。
3. 從舊版升級時請先備份，在原本的擴充功能資料夾取代檔案，再按「重新載入」。改用另一個資料夾可能會變更擴充功能 ID，因而讀不到原有設定與詞典。

## 開始使用

在擴充功能設定中匯入詞典。可從網頁版下載 `hanja_dict.zip`，解壓縮後匯入 DB 檔。只用本機規則不需要 API；啟用模型審核時，待審核文字可能會傳送至你選擇的服務。

## 致謝

感謝 Kiwi、Pyodide、fflate 專案，以及韓國國立國語院編纂的《韓國語基礎詞典》。預製詞典的文字資料採用 [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)。
