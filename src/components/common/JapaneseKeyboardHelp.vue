<template>
  <!-- How to type Japanese on Windows. Only for screens where the learner writes with a keyboard. -->
  <details class="keyboard-help">
    <summary><i class="bi bi-keyboard" aria-hidden="true"></i> Cách gõ tiếng Nhật trên Windows</summary>
    <div class="help-body">
      <section>
        <h3>Chuyển qua lại Anh ↔ Nhật</h3>
        <ul class="help-keys">
          <li><span class="key-combo"><kbd>Win</kbd><kbd>Space</kbd></span> Đổi bàn phím: tiếng Anh (ENG) ↔ tiếng Nhật (日本語)</li>
          <li><span class="key-combo"><kbd>Alt</kbd><kbd>`</kbd></span> Khi đang ở bàn phím Nhật: đổi <b>A</b> (chữ Latin) ↔ <b lang="ja">あ</b> (Hiragana). Phím <kbd>`</kbd> nằm trên phím Tab. Bấm chuột vào chữ A/<span lang="ja">あ</span> ở góc phải thanh tác vụ cũng được.</li>
        </ul>
      </section>
      <section>
        <h3>Gõ và chọn Kanji</h3>
        <ul class="help-keys">
          <li><span class="key-combo"><kbd>Space</kbd></span> Gõ âm Latin rồi bấm để đổi sang Kanji: <code>gakusei</code> → <span lang="ja">がくせい</span> → <span lang="ja">学生</span>. Bấm tiếp để xem chữ khác.</li>
          <li><span class="key-combo"><kbd>Enter</kbd></span> Lần đầu để chốt chữ, bấm thêm lần nữa mới gửi câu.</li>
          <li><span class="key-combo"><kbd>F7</kbd></span> Đổi chữ đang gõ sang Katakana.</li>
        </ul>
        <p>Âm đặc biệt: <span lang="ja">ん</span> = <code>nn</code> · <span lang="ja">きって</span> = <code>kitte</code> · <span lang="ja">きゃ</span> = <code>kya</code> · <span lang="ja">ー</span> = phím <kbd>-</kbd> · trợ từ <span lang="ja">は</span> = <code>ha</code>, <span lang="ja">へ</span> = <code>he</code>, <span lang="ja">を</span> = <code>wo</code></p>
      </section>
      <section>
        <h3>Chưa có bàn phím tiếng Nhật?</h3>
        <p>Mở <b>Cài đặt (Settings)</b> → <b>Thời gian &amp; ngôn ngữ (Time &amp; language)</b> → <b>Ngôn ngữ (Language)</b> → <b>Thêm ngôn ngữ (Add a language)</b> → chọn <b lang="ja">日本語</b> rồi cài đặt.</p>
        <p>Đang bật UniKey hoặc EVKey? Hãy chuyển sang chế độ <b>E</b> trước khi gõ tiếng Nhật để chữ không bị lỗi.</p>
      </section>
    </div>
  </details>
</template>

<style scoped>
.keyboard-help { border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); color: var(--text-body); font-size: 14px; }
.keyboard-help summary { padding: 8px 12px; border-radius: 10px; color: var(--jade); font-size: 13px; font-weight: 600; cursor: pointer; }
.keyboard-help summary:focus-visible { outline: 2px solid var(--jade); outline-offset: 1px; }
.help-body { display: grid; gap: 14px; padding: 4px 14px 14px; line-height: 1.6; }
.help-body h3 { margin: 0 0 6px; color: var(--text-strong); font-size: 14px; font-weight: 650; }
.help-body p { margin: 6px 0 0; }
.help-keys { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.help-keys li { position: relative; padding-left: 106px; }
.key-combo { position: absolute; left: 0; display: inline-flex; gap: 4px; }
kbd { padding: 1px 7px; border: 1px solid var(--line-strong); border-bottom-width: 2px; border-radius: 6px; background: var(--surface); color: var(--text-strong); font-family: inherit; font-size: 12px; font-weight: 600; }
code { color: var(--jade); font-size: 13px; }

/* Phones and tablets have their own keyboard switch. */
@media (hover: none) and (pointer: coarse) { .keyboard-help { display: none; } }
</style>
