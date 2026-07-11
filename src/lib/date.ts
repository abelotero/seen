const DATE_SEEN_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function padDatePart(value: number) {
  return String(value).padStart(2, "0");
}

export function formatDateForSupabase(date: Date): string {
  return [
    date.getFullYear(),
    padDatePart(date.getMonth() + 1),
    padDatePart(date.getDate())
  ].join("-");
}

export function parseDateSeen(value: string): Date | null {
  const match = DATE_SEEN_PATTERN.exec(value.trim());

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsedDate = new Date(year, month - 1, day);

  if (
    parsedDate.getFullYear() !== year ||
    parsedDate.getMonth() !== month - 1 ||
    parsedDate.getDate() !== day
  ) {
    return null;
  }

  return parsedDate;
}

export function isValidDateSeen(value: string): boolean {
  return parseDateSeen(value) !== null;
}

export function isDateSeenAfterLocalToday(
  value: string,
  now = new Date()
): boolean {
  const parsedDate = parseDateSeen(value);

  if (!parsedDate) {
    return false;
  }

  const localToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  return parsedDate.getTime() > localToday.getTime();
}
