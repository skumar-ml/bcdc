//CLT class page: accordion logic for the FAQ items
document.addEventListener('DOMContentLoaded', function () {
  initializeFAQAccordion();
});
function initializeFAQAccordion() {
  const faqItems = document.querySelectorAll('.faq-item');

  faqItems.forEach(item => {
    const header = item.querySelector('.faq-header');
    const body = item.querySelector('.faq-body');

    header.addEventListener('click', function () {
      if (item.classList.contains('open')) {
        item.classList.remove('open');
        body.style.maxHeight = '0';
      } else {
        // Close any other open FAQ items
        faqItems.forEach(faq => {
          faq.classList.remove('open');
          faq.querySelector('.faq-body').style.maxHeight = '0';
        });
        // Open the current FAQ item
        item.classList.add('open');
        body.style.maxHeight = body.scrollHeight + 'px'; // Set max-height dynamically based on content height
      }
    });
  });
}
