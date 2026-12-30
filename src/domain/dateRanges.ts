/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

export type DateBound = {
  start: number;
  end: number;
};

export const inDateRanges = (date: number, ranges: DateBound[]): boolean => {
  return ranges.some((range) => date >= range.start && date <= range.end);
};
