import { expect, it } from 'vitest'
import { kanjiWriter } from '../kanjiWriting'

const write = (contentNihongo: string, choices: string[] = [], type = '練習 A · Luyện tập A') => {
  const writer = kanjiWriter(type, { contentNihongo, answerA: choices[0], answerB: choices[1], answerC: choices[2], answerD: choices[3] })
  return [contentNihongo, ...choices].map(writer)
}

it('writes the words of a question and of its choices in kanji', () => {
  expect(write('<p>わたしは きょう <u>くるま</u>で いきます。</p>', ['わかりました', 'わかいです'])).toEqual(['<p>私は 今日 <u>車</u>で 行きます。</p>', '分かりました', '若いです'])
  expect(write('子どもがわたしの ほんを よんで、130年 まえに 3年まえの')).toEqual(['子供が私の 本を よんで、130年 前に 3年前の'])
})

it('chooses the kanji that fits the question', () => {
  expect(write('かぜを ひいて')[0]).toBe('風邪を 引いて')
  expect(write('かぜが つよい')[0]).toBe('風が 強い')
  expect(write('電気を つけて、気を つけて、歴史に ついて')[0]).toBe('電気を 点けて、気を 付けて、歴史に ついて')
  expect(write('にわに はなが あります。はなして ください')[0]).toBe('庭に 花が あります。話して ください')
})

it('leaves words alone that are usually written in kana or only look alike', () => {
  for (const text of ['すみませんが、もっと ゆっくり して ください', '雨に よると', 'すき焼きを', 'ほんと？', '食べた ことが あります']) expect(write(text)[0]).toBe(text)
})

it('keeps questions about reading and writing as printed', () => {
  expect(write('<u>強い</u>です', ['つめたい', 'つよい'], '＿＿＿のことばはひらがなでどう書きますか。')).toEqual(['<u>強い</u>です', 'つめたい', 'つよい'])
  expect(write('くるま là cách đọc nào?', ['くるま'])[1]).toBe('くるま')
  expect(write('これは「こしょう」と 読みます。くるまが こしょうしました')[0]).toBe('これは「こしょう」と 読みます。車が 故障しました')
  expect(write('来い（こい）')[0]).toBe('来い（こい）')
})

it('never makes two choices the same', () => {
  const choices = ['こない', 'きない', 'きません']
  expect(write('彼は パーティーに（ ）かも しれません。', choices).slice(1)).toEqual(choices)
})
