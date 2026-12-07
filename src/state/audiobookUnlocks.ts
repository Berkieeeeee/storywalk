export function getUnlockedAudiobookIds(
  books: readonly { id: string }[],
  blockedIds: ReadonlySet<string>,
  completedIds: ReadonlySet<string>,
) {
  const allowedBooks = books.filter((book) => !blockedIds.has(book.id));
  return new Set(
    allowedBooks
      .filter((book, index) => index === 0 || completedIds.has(book.id) || completedIds.has(allowedBooks[index - 1].id))
      .map((book) => book.id),
  );
}
