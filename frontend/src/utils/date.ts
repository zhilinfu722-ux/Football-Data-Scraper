/**
 * Convert UTC date string to Beijing time (UTC+8) display string.
 * Backend stores UTC; frontend displays Asia/Shanghai.
 * @param utcDateString - ISO date string from backend (UTC)
 * @returns Formatted string like "12月22日 20:00"
 */
export function formatToBeijingTime(utcDateString: string | undefined | null): string {
  if (!utcDateString) return '--';

  const date = new Date(utcDateString);
  const beijing = new Date(date.getTime() + 8 * 60 * 60 * 1000);

  const month = beijing.getMonth() + 1;
  const day = beijing.getDate();
  const hours = String(beijing.getHours()).padStart(2, '0');
  const minutes = String(beijing.getMinutes()).padStart(2, '0');

  return `${month}月${day}日 ${hours}:${minutes}`;
}

/**
 * Convert UTC date string to Beijing date only (no time).
 */
export function formatToBeijingDate(utcDateString: string | undefined | null): string {
  if (!utcDateString) return '--';

  const date = new Date(utcDateString);
  const beijing = new Date(date.getTime() + 8 * 60 * 60 * 1000);

  const month = beijing.getMonth() + 1;
  const day = beijing.getDate();
  return `${month}月${day}日`;
}
