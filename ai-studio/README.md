# 🎬 AI 제작소

AI 직원 11명이 롱폼 영상 한 편을 단계별로 만드는 제작 라인입니다. (AI 오피스와 따로, 동시에 켤 수 있어요. 주소: http://localhost:3941)

## 설치 (윈도우)
윈도우키 + R → 아래 한 줄 붙여넣고 Enter

```
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/nextkeybr/test-project/claude/ecstatic-lovelace-echyjs/ai-studio/install-win.ps1 | iex"
```

설치되는 곳: 사용자 폴더의 `AI-Studio`, 바탕화면 `AI제작소` 아이콘.

## 맥
```bash
curl -fsSL https://raw.githubusercontent.com/nextkeybr/test-project/claude/ecstatic-lovelace-echyjs/ai-studio/install-mac.sh | bash
```

## 직원 (Claude 2 · Codex 9)
PD, 막내작가, 메인작가(Claude), 연출가, 아트, 모션그래픽, AI영상, 사운드, 1차검수, 감독(Claude), 편집자

## 제작 흐름
브리프 → 리서치 → 대본 → 장면표 → 1차 검수(불통과면 자동 보완 1회) → 🔔 승인 ①
→ (다음 업데이트) 나레이션 → 이미지·모션그래픽 → 🔔 승인 ② → AI 영상 자동 생성·다운로드 → 편집

## 지침 카드
- 직원 지침: 직원 선택 → 📋 지침 / 직원 관리 → 📋 지침
- 공통 지침: 직원 관리 → 📋 모든 직원 공통 지침
- 이번 영상 지침: 제작 보드 → 이번 영상 지침 탭
- 카드마다 켜기/끄기·고치기·순서·삭제. 다음 업무부터 바로 적용. 업데이트해도 지워지지 않아요 (data/rules 에 저장).
