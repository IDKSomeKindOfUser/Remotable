/**
 * A mailto link with encoded parts; the address keeps its literal "@" separator.
 * The site passes an empty body: Gmail answers 400 to a long link, so the letter is pasted by hand.
 */
export function mailLink(email: string, subject: string, body: string): string {
  const address = email
    .toWellFormed()
    .split("@")
    .map((part) => encodeURIComponent(part))
    .join("@");
  const subjectText = encodeURIComponent(subject.toWellFormed());
  const bodyText = encodeURIComponent(body.toWellFormed().replace(/\r\n|\r|\n/g, "\r\n"));
  return `mailto:${address}?subject=${subjectText}&body=${bodyText}`;
}
