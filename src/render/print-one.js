// Printing one block of a page and nothing else: an invoice for a client, or a table as a report.
//
// The page-level Print button prints everything, which is right for a page. Here the intent is
// narrower, so the block marks itself as the target and the print stylesheet hides its neighbours.
//
// A section is a block too, so everything around the target is marked as well. Until 3.24.1 the
// section was hidden as one of the neighbours and took the table inside it along: an empty page.

/** @param {HTMLElement} card  the drawn invoice or table, on a live page */
export function printOne(card) {
  const root = document.getElementById('anupress-root') || document.body;
  const target = card.closest('.ap-block') || card;
  const around = [];
  for (let b = target.parentElement?.closest('.ap-block'); b; b = b.parentElement?.closest('.ap-block')) around.push(b);

  // Cleared on afterprint, and also on a timer, because a user who cancels the dialog fires
  // afterprint on most browsers but not reliably on all of them, and a page stuck in print-only
  // mode would look broken.
  const clear = () => {
    clearTimeout(timer);
    window.removeEventListener('afterprint', clear);
    root.removeAttribute('data-print-only');
    target.classList.remove('is-printtarget');
    for (const b of around) b.classList.remove('has-printtarget');
  };
  const timer = setTimeout(clear, 60000);
  window.addEventListener('afterprint', clear);

  target.classList.add('is-printtarget');
  for (const b of around) b.classList.add('has-printtarget');
  root.setAttribute('data-print-only', '1');
  window.print();
}
