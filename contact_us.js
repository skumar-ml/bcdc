//drodpown logic
document.querySelectorAll('.location-header-dropdown-wapper').forEach(function(wrapper) {
  wrapper.style.cursor = 'pointer';

  var detailWapper = wrapper.parentElement;
  var detailGrid = detailWapper.querySelector('.location-detail-grid');

  // Set default state to closed
  if (detailGrid) detailGrid.classList.add('is-hidden');
  if (detailWapper) detailWapper.classList.add('padding-bottom-0');

  wrapper.addEventListener('click', function() {
    var icon = wrapper.querySelector('.location-dropdown-icon');

    if (detailGrid) {
      detailGrid.classList.toggle('is-hidden');
    }

    if (detailWapper) {
      detailWapper.classList.toggle('padding-bottom-0');
    }

    if (icon) {
      icon.classList.toggle('is-rotated');
    }
  });
});
