/**
 * The Library tab's first screen: saved conversations. Glossaries sit beside them
 * under a segmented control, as web's sidebar groups History and Glossaries under
 * "Library"; the screen draws no accent, since every row is its own way in.
 */

import { HistoryList } from '@/components/library/history-list';
import { LibraryHeader } from '@/components/library/library-header';

export default function HistoryScreen() {
  return <HistoryList header={<LibraryHeader current="history" />} />;
}
