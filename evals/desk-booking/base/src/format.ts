const two = (n: number): string => String(n).padStart(2, "0");

export const clock = (minutes: number): string => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
