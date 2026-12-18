import type { Locale } from './types';

export interface NightingaleStrings {
  readonly appTitle: string;
  readonly appSubtitle: string;
  readonly songbookTab: string;
  readonly queueTab: string;
  readonly leaderboardTab: string;
  readonly searchPlaceholder: string;
  readonly dropHint: string;
  readonly importFilesBtn: string;
  readonly exportSongbookBtn: string;
  readonly importSongbookBtn: string;
  readonly singNowBtn: string;
  readonly addToQueueBtn: string;
  readonly vocalGuideOn: string;
  readonly vocalGuideOff: string;
  readonly keyLabel: string;
  readonly tempoLabel: string;
  readonly practiceModeBtn: string;
  readonly liveMicBtn: string;
  readonly lrcEditorBtn: string;
  readonly openAiBtn: string;
  readonly aiDrawerTitle: string;
  readonly aiDrawerSubtitle: string;
  readonly aiModelSlotLabel: string;
  readonly aiGoalLabel: string;
  readonly aiGoalPlaceholder: string;
  readonly aiSampleBtn: string;
  readonly aiGenerateBtn: string;
  readonly aiGeneratingBtn: string;
  readonly aiCancelBtn: string;
  readonly aiPreviewHeading: string;
  readonly aiVocalTipsHeading: string;
  readonly aiApplyBtn: string;
  readonly aiAppliedBadge: string;
  readonly aiNotice: string;
  readonly linesUnit: string;
  readonly scoreLabel: string;
  readonly comboLabel: string;
  readonly accuracyLabel: string;
  readonly gradeLabel: string;
  readonly stageCompleteHeading: string;
  readonly saveScoreBtn: string;
  readonly singAgainBtn: string;
  readonly nextInQueueBtn: string;
  readonly queueEmpty: string;
  readonly leaderboardEmpty: string;
  readonly lrcEditorTitle: string;
  readonly exportLrcBtn: string;
  readonly saveLrcBtn: string;
  readonly stampTimeBtn: string;
  readonly practiceSliderLabel: string;
}

const EN: NightingaleStrings = {
  appTitle: 'Nightingale',
  appSubtitle: 'Home Karaoke Stage',
  songbookTab: 'Songbook',
  queueTab: 'Party Queue',
  leaderboardTab: 'Leaderboard',
  searchPlaceholder: 'Search songs, artists, keys…',
  dropHint: 'Drop .mp3/.wav/.ogg + .lrc here',
  importFilesBtn: 'Import .lrc / Audio',
  exportSongbookBtn: 'Export JSON',
  importSongbookBtn: 'Import JSON',
  singNowBtn: 'Sing',
  addToQueueBtn: '+ Queue',
  vocalGuideOn: 'Vocal Guide On',
  vocalGuideOff: 'Vocal Guide Off',
  keyLabel: 'Key',
  tempoLabel: 'Tempo',
  practiceModeBtn: 'Practice Mode',
  liveMicBtn: 'Live Mic',
  lrcEditorBtn: 'LRC Editor',
  openAiBtn: 'AI Vocal Coach',
  aiDrawerTitle: 'AI Karaoke Songwriter & Vocal Coach',
  aiDrawerSubtitle: 'Compose custom timestamped .lrc duets, target melody guides & vocal breath tips on demand.',
  aiModelSlotLabel: 'Model Slot · vocal_coach',
  aiGoalLabel: 'Song Theme or Vocal Range Goal',
  aiGoalPlaceholder: 'e.g. Write an upbeat 112 BPM synth-pop karaoke duet in G Major with timestamped LRC lines, target melody notes, and 2 vocal breath tips…',
  aiSampleBtn: 'Load Sample Prompt',
  aiGenerateBtn: 'Generate Karaoke Song',
  aiGeneratingBtn: 'Writing Song & Melody…',
  aiCancelBtn: 'Cancel',
  aiPreviewHeading: 'Generated Karaoke Chart',
  aiVocalTipsHeading: 'Vocal Breath & Warm-up Tips',
  aiApplyBtn: 'Add Song to Stage & Queue',
  aiAppliedBadge: 'Added to Stage & Queue',
  aiNotice: 'AI generations run on demand through your selected Nimi Runtime model slot. All local songs, queue items, .lrc edits, and scores stay stored on this device.',
  linesUnit: 'LRC lines',
  scoreLabel: 'Score',
  comboLabel: 'Combo',
  accuracyLabel: 'Pitch',
  gradeLabel: 'Rank',
  stageCompleteHeading: 'Encore Complete!',
  saveScoreBtn: 'Save to Leaderboard',
  singAgainBtn: 'Sing Again',
  nextInQueueBtn: 'Next in Queue',
  queueEmpty: 'Party queue is empty. Click + Queue on any song to line up your next performance.',
  leaderboardEmpty: 'Finish a song on stage to record your first S / A / B / C Vocal Score.',
  lrcEditorTitle: 'Synchronized .lrc Lyric & Timing Editor',
  exportLrcBtn: 'Export .lrc',
  saveLrcBtn: 'Apply LRC Changes',
  stampTimeBtn: 'Stamp Current Time',
  practiceSliderLabel: 'Practice Pitch Offset',
};

const ZH: NightingaleStrings = {
  appTitle: 'Nightingale',
  appSubtitle: '家庭卡拉OK舞台',
  songbookTab: '曲库',
  queueTab: '点歌队列',
  leaderboardTab: '评分榜',
  searchPlaceholder: '搜索歌曲、歌手或调式…',
  dropHint: '拖拽本地 .mp3/.wav/.ogg + .lrc 到此',
  importFilesBtn: '导入 .lrc / 音频',
  exportSongbookBtn: '导出曲库 JSON',
  importSongbookBtn: '导入曲库 JSON',
  singNowBtn: '开唱',
  addToQueueBtn: '+ 点歌',
  vocalGuideOn: '原唱导唱：开',
  vocalGuideOff: '原唱导唱：关',
  keyLabel: '升降调',
  tempoLabel: '变速',
  practiceModeBtn: '无麦练习模式',
  liveMicBtn: '实时麦克风',
  lrcEditorBtn: 'LRC 歌词编辑',
  openAiBtn: 'AI 声乐教练',
  aiDrawerTitle: 'AI 卡拉OK词曲创作与声乐教练',
  aiDrawerSubtitle: '按需创作带精确时间戳的 .lrc 对唱曲目、目标旋律音高线与气息技巧。',
  aiModelSlotLabel: '模型槽位 · vocal_coach',
  aiGoalLabel: '歌曲主题或声乐练习目标',
  aiGoalPlaceholder: '例如：创作一首 112 BPM G 大调合成器流行卡拉OK对唱，包含时间戳 LRC 歌词、目标旋律音高与 2 条气息技巧…',
  aiSampleBtn: '填入示例提示词',
  aiGenerateBtn: '生成卡拉OK曲目',
  aiGeneratingBtn: '正在谱写词曲与音高…',
  aiCancelBtn: '取消',
  aiPreviewHeading: '已生成卡拉OK曲谱',
  aiVocalTipsHeading: '声乐气息与开声提示',
  aiApplyBtn: '一键加入舞台与点歌队列',
  aiAppliedBadge: '已加入舞台与队列',
  aiNotice: 'AI 创作按需通过您选定的 Nimi Runtime 模型槽位运行；本地曲库、点歌队列、LRC 编辑与评分榜全部保存在本地设备。',
  linesUnit: '句 LRC',
  scoreLabel: '得分',
  comboLabel: '连击',
  accuracyLabel: '音准',
  gradeLabel: '评级',
  stageCompleteHeading: '演唱完成！',
  saveScoreBtn: '保存到本地评分榜',
  singAgainBtn: '再唱一遍',
  nextInQueueBtn: '切下一首',
  queueEmpty: '点歌队列为空。在曲库中点击「+ 点歌」即可为朋友排歌。',
  leaderboardEmpty: '唱完一首歌即可在此记录你的 S / A / B / C 本地声乐评分榜。',
  lrcEditorTitle: '同步 .lrc 歌词与时间轴编辑器',
  exportLrcBtn: '导出 .lrc',
  saveLrcBtn: '保存 LRC 修改',
  stampTimeBtn: '打上当前时间点',
  practiceSliderLabel: '模拟音准微调',
};

export function getStrings(locale: Locale): NightingaleStrings {
  return locale === 'zh' ? ZH : EN;
}
