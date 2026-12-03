# 한국어 한자어·외래어 주석 도구 · Korean Annotator

[简体中文](README.md) · [繁體中文](README.zh-TW.md) · [English](README.en.md) · [日本語](README.ja.md) · **한국어**

한국어 글에 **한자어의 한자**(경제 → 經濟)와 외래어의 원어 표기(커피 → coffee)를 달아 주는 Chrome / Edge 확장 프로그램입니다. 한국어를 공부하거나 국한문혼용 문서를 읽을 때 쓸 수 있습니다. 웹, EPUB, SRT는 따로 설치할 수 있습니다.

## 팝업 사전과 무엇이 다른가요?

단어마다 사전을 열지 않아도 본문에서 바로 주석을 볼 수 있습니다. 한글을 무조건 한자로 바꾸지 않고 사전과 문맥으로 뜻을 구분합니다. 로컬 주석에는 API가 필요 없고, 필요할 때만 모델 검토를 켤 수 있습니다.

## 확장 프로그램 선택

- **[웹 버전](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/web-v2.0.2)**： 한자 위의 한글과 외래어 위의 원어 표기를 각각 항상 표시하거나, 마우스를 올리거나 탭할 때만 표시하거나, 숨길 수 있습니다.
- **[EPUB 버전](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/epub-v2.0.0)**：한국어 EPUB을 열어 장별로 주석을 붙이고, 원래 장 구성을 유지한 새 EPUB으로 내보냅니다.
- **[SRT 자막 버전](https://github.com/aetherion-nox/Korean-Annotator/releases/tag/srt-v2.0.0)**：`.srt`를 불러와 주석이 붙은 자막으로 내보냅니다. 원래 시간 정보와 다른 언어의 줄을 유지하며, 참고 자막을 사용해 인명 등의 애매한 표현을 판별하는 데 도움을 받을 수 있습니다.

## 설치 및 업데이트

1. 위 링크에서 원하는 버전의 ZIP을 내려받아 압축을 풉니다.
2. Chrome 또는 Edge의 확장 프로그램 관리 화면에서 개발자 모드를 켜고, 압축을 푼 확장 프로그램을 로드하는 메뉴에서 `manifest.json`이 있는 폴더를 선택합니다.
3. 업데이트할 때는 먼저 백업한 후 기존 확장 프로그램 폴더의 파일을 교체하고 다시 로드합니다. 다른 폴더에서 로드하면 확장 프로그램 ID가 바뀌어 기존 설정이나 사전을 읽지 못할 수 있습니다.

## 사용 시작

확장 프로그램 설정에서 사전을 가져옵니다. 웹 버전의 `hanja_dict.zip`을 내려받아 압축을 풀고 DB 파일을 가져올 수 있습니다. 로컬 주석에는 API가 필요하지 않습니다. 모델 검토를 켜면 검토 대상 텍스트가 선택한 서비스로 전송될 수 있습니다.

## 감사의 말

Kiwi, Pyodide, fflate 프로젝트와 《한국어기초사전》을 편찬한 국립국어원에 감사드립니다. 배포용 사전의 텍스트 데이터에는 [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)이 적용됩니다.
