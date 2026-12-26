/** A trail in words. */
export interface TrailText {
  /** For a list under a heading: "Railway stations in Japan". */
  readonly subject: string;
  /** Such as "6 places in 10 minutes". */
  readonly detail: string;
  /** For a trail that stands alone. */
  readonly sentence: string;
}
