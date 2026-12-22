function daysBetween(start, end) {
  return Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export function calculateStreaks(days, today = new Date().toISOString().slice(0, 10)) {
  const byDate = new Map(days.map((day) => [day.date, day.count]));
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  let current = 0;
  let currentEnd = "";
  let currentStart = "";

  if ((byDate.get(today) || 0) > 0 || (byDate.get(yesterday) || 0) > 0) {
    let cursor = (byDate.get(today) || 0) > 0 ? today : yesterday;
    currentEnd = cursor;
    while ((byDate.get(cursor) || 0) > 0) {
      current += 1;
      currentStart = cursor;
      cursor = new Date(Date.parse(`${cursor}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    }
  }

  let longest = { count: 0, startDate: null, endDate: null };
  let run = { count: 0, startDate: null, endDate: null };
  let previousDate = null;
  for (const day of days) {
    if (day.count > 0) {
      if (run.count > 0 && previousDate && daysBetween(previousDate, day.date) === 1) {
        run.count += 1;
        run.endDate = day.date;
      } else {
        run = { count: 1, startDate: day.date, endDate: day.date };
      }
      if (run.count > longest.count) longest = { ...run };
    } else {
      run = { count: 0, startDate: null, endDate: null };
    }
    previousDate = day.date;
  }

  return {
    current: { count: current, startDate: current ? currentStart : null, endDate: current ? currentEnd : null },
    longest,
  };
}
