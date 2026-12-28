// Labels and image indices used by the Maiyatian web client's libs/emojis module.
const labels = [
  "微笑", "撇嘴", "色", "发呆", "得意", "流泪", "害羞", "闭嘴", "睡", "大哭",
  "尴尬", "发怒", "调皮", "呲牙", "惊讶", "难过", "酷", "冷汗", "抓狂", "吐",
  "偷笑", "卖萌", "白眼", "傲慢", "饥饿", "困", "惊恐", "流汗", "憨笑", "飞吻",
  "奋斗", "咒骂", "疑问", "嘘", "晕", "笑嘻嘻", "衰", "骷髅", "敲打", "再见",
  "擦汗", "抠鼻", "左哼哼", "右哼哼", "哈欠", "鄙视", "委屈", "阴险", "亲亲", "可怜",
  "菜刀", "西瓜", "啤酒", "篮球", "乒乓", "咖啡", "饭", "猪头", "玫瑰", "凋谢",
  "嘴唇", "爱心", "心碎", "蛋糕", "闪电", "炸弹", "刀", "足球", "瓢虫", "便便",
  "月亮", "太阳", "礼物", "拥抱", "强", "弱", "握手", "胜利", "抱拳", "勾引",
  "拳头", "差劲", "爱你", "NO", "OK", "饮料", "疯了", "鼓掌", "坏笑", "快哭了",
  "糗大了", "吓", "悠闲", "愉快",
];
const baseUrl = "https://waimaie.meituan.com/v1/mss_0e4451a82e1d428f9fc3b99c0b3ebf15/waimaie/emoji/v1/";
const images = new Map(labels.map((label, index) => [`[${label}]`, `${baseUrl}smiley_${index}.png`]));
export const imEmojiOptions = labels.map(label => ({ type: "emoji" as const, text: `[${label}]`, url: images.get(`[${label}]`)! }));

export type ImTextPart = { type: "text"; text: string } | { type: "emoji"; text: string; url: string };

export function splitImEmoji(content: string): ImTextPart[] {
  const parts: ImTextPart[] = [];
  let offset = 0;
  for (const match of content.matchAll(/\[[^\[\]\r\n]{1,12}\]/g)) {
    const url = images.get(match[0]);
    if (!url) continue;
    const index = match.index!;
    if (index > offset) parts.push({ type: "text", text: content.slice(offset, index) });
    parts.push({ type: "emoji", text: match[0], url });
    offset = index + match[0].length;
  }
  if (offset < content.length) parts.push({ type: "text", text: content.slice(offset) });
  return parts;
}
