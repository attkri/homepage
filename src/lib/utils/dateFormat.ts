import { format } from "date-fns";
import { de } from "date-fns/locale";

const berlinDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateFormat = (
  date: Date | string,
  pattern: string = "dd. MMM yyyy",
): string => {
  // Keep calendar dates intact; convert timestamps before formatting the day.
  const day = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : berlinDate.format(new Date(date));
  return format(new Date(`${day}T12:00:00`), pattern, { locale: de });
};

export default dateFormat;
