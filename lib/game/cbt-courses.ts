import type { CbtQuestion } from './cbt'
import { GST111_ECONOMY } from './cbt-gst111'

/** Courses you can practise at the ICT. Add one here when its past questions arrive. */
export type CbtCourse = { code: string; title: string; bank: CbtQuestion[] }

export const CBT_COURSES: CbtCourse[] = [{ code: 'GST111', title: 'Economic Perspective', bank: GST111_ECONOMY }]
