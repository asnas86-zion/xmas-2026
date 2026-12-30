// ─────────────────────────────────────────────────────────────
//  여기만 고치면 문구·제스처·느낌을 바꿀 수 있어요.
//  마지막 메시지는 코드를 고치지 않아도 make.html 에서 사람마다 다른 링크로 만들 수 있어요.
// ─────────────────────────────────────────────────────────────
const params = new URLSearchParams(location.search);
const fromLink = (key, fallback) => {
  const v = params.get(key);
  return v && v.trim() ? v.trim().slice(0, 120) : fallback;
};

export const CONFIG = {
  // 입자 개수 (많을수록 촘촘하지만 무거워져요. 노트북이면 8000~12000 권장)
  particles: 11000,

  // 마지막 장면(주먹 ✊) 문구
  //   링크 뒤에 ?to=이름&msg=메시지 를 붙이면 그 값으로 바뀌어요 (make.html 이 만들어 줌)
  message: {
    title: 'Happy New Year',
    year: fromLink('year', '2027'),
    to: fromLink('to', ''),                                  // 받는 사람 (비우면 표시 안 함)
    subtitle: fromLink('msg', '올 한해 모두 고생하셨고 감사했어요~\n2027년도 화이팅~!\n새해복 많이 받으세요~♥'), // 마지막 메시지 (\n = 줄바꿈, 최대 3줄)
  },

  // 손가락 개수 → 장면
  // 사용 가능한 장면: sunrise, pouch, sheep, toast, firework, finale
  gestures: {
    0: 'finale',    // ✊ 주먹
    1: 'sunrise',   // ☝️ 해돋이
    2: 'pouch',     // ✌️ 복주머니
    3: 'sheep',     // 양 (2027 정미년)
    4: 'toast',     // 샴페인 건배
    5: 'firework',  // 🖐 불꽃놀이
  },

  // 처음 시작할 때 순서대로 안내하는 가이드
  guide: {
    enabled: true,
    // text: 큰 안내 문구, tip: 아래 작은 도움말, done: 그래픽이 나왔을 때 문구
    //  그래픽이 다 그려지고 nextDelay 초 뒤에 다음 안내로 넘어가요
    nextDelay: 2,
    steps: [
      { n: 1, text: '☝️ 카메라를 향해 손가락 1개를 들어 보세요', tip: '손이 화면에 잘 보이도록 카메라 앞에 들어 주세요', done: '🌅 새해 첫 해가 떠올라요!' },
      { n: 2, text: '✌️ 이번엔 손가락 2개를 들어 보세요', tip: '브이(V)처럼 두 손가락을 펴 주세요', done: '🧧 복주머니 가득 복 받으세요!' },
      { n: 3, text: '🤟 손가락 3개를 들어 보세요', tip: '엄지는 접고 세 손가락을 펴 주세요', done: '🐑 2027년은 양의 해!' },
      { n: 4, text: '손가락 4개를 들어 보세요', tip: '엄지만 접고 네 손가락을 펴 주세요', done: '🥂 건배! 올해도 수고 많았어요' },
      { n: 5, text: '🖐 손가락 5개를 모두 펴 보세요', tip: '손바닥이 카메라를 보도록 활짝 펴 주세요', done: '🎆 펑! 새해 불꽃놀이!' },
      { n: 0, text: '✊ 마지막으로 주먹을 쥐어 보세요', tip: '새해 메시지가 도착해요', done: '' },
    ],
    finish: '이제 자유롭게 손을 움직여 보세요 ✨',
  },

  // 배경 음악
  //   file 이 비어 있으면 브라우저가 직접 연주하는 오르골 'Auld Lang Syne'(작별/새해 노래, 저작권 만료곡)이 나와요.
  //   다른 곡을 쓰려면 mp3 파일을 이 폴더에 넣고 file: 'music.mp3' 처럼 적어 주세요. (사용할 권리가 있는 음원만)
  music: { enabled: true, file: '', volume: 0.5 },

  // 손을 움직이면 그래픽이 따라 움직이기
  follow: { enabled: true, strength: 1, smooth: 0.12 },

  stableMs: 280,
  lostMs: 1600,
  thumbRatio: 0.78,

  timing: { gather: 0.55, build: 1.7, fly: 0.45 },
};
