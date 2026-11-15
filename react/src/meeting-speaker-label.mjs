export function meetingSpeakerLabel(id, participants = {}) {
  if (!id) return '参会人';
  const name = participants?.[id]?.name?.trim();
  if (name) return name;
  if (id === 'unknown') return '未识别';
  const match = /^speaker-(\d+)$/.exec(id);
  return match ? `说话人 ${Number(match[1])}` : id;
}
