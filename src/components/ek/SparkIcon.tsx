import type { SVGProps } from "react";

/** A flame carrying a star, shared by all Spark actions. */
export function SparkIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M12 2c1 5-3 6-3 10 0 2 1 3 2 4-4-1-5-3-5-5-3 4-2 11 6 11 7 0 9-6 6-10-1-2-4-3-6-10Z" />
    <path d="m14 12 .8 2.2L17 15l-2.2.8L14 18l-.8-2.2L11 15l2.2-.8Z" />
  </svg>;
}