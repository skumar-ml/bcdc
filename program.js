/*
Program page behavior for pricing tabs, sidebar section scrolling, and Read More / Read Less.
Activates the first .tab-item-pricing tab, offsets sidebar jumps below #main-nav-bar,
and toggles the extra description paragraph.
*/

document.addEventListener('DOMContentLoaded', function() {
     initializeTabs();
     
     function initializeTabs() {
      // Get all tab links
      var tabLinks = document.querySelectorAll('.tab-item-pricing');

      // Remove 'w--current' class from all tabs
      tabLinks.forEach(function(tabLink) {
        tabLink.classList.remove('w--current');
        tabLink.setAttribute('aria-selected', 'false');
      });

      // Set the first tab as active
      if (tabLinks.length > 0) {
        var firstTabLink = tabLinks[0];
        firstTabLink.classList.add('w--current');
        firstTabLink.setAttribute('aria-selected', 'true');

        var firstTabContent = document.querySelector(firstTabLink.getAttribute('href'));
        if (firstTabContent) {
          firstTabContent.style.display = 'block';
        }
      }
    }
}); 



  
document.addEventListener('DOMContentLoaded', function() {
     //initializeTabs();
     toggleReadMoreReadLess();
     
    // Function to handle scrolling with offset
    function handleNavigationOffset() {
        const navLinks = document.querySelectorAll('#sidebar .link-item');
        const mainNavBar = document.getElementById('main-nav-bar');
        const navBarHeight = mainNavBar.offsetHeight;
        navLinks[0].classList.add("w--current");
        navLinks.forEach(link => {
            link.addEventListener('click', function(event) {
                event.stopImmediatePropagation();
                event.preventDefault();
                const targetId = this.getAttribute('href').substring(1);
                const targetElement = document.getElementById(targetId);

                if (targetElement) {
                    const elementPosition = targetElement.getBoundingClientRect().top;
                    const offsetPosition = elementPosition + window.pageYOffset - navBarHeight;

                    window.scrollTo({
                        top: offsetPosition,
                        behavior: 'smooth'
                    });
                } else {
                    console.error('Target element not found:', targetId);
                }
            });
        });
    }

    // Initialize navigation offset handling
    handleNavigationOffset();
});

function toggleReadMoreReadLess() {
            // Initially hide the second paragraph and the read less link
            $('.main-text.para-2').hide();
            $('.read-less-link').hide();

            $('.read-more-link').click(function(e) {
                e.preventDefault(); // Prevent the default link behavior
                $(this).hide(); // Hide the read more link
                $('.main-text.para-2').show(); // Show the second paragraph
                $('.read-less-link').show(); // Show the read less link
            });

            $('.read-less-link').click(function(e) {
                e.preventDefault(); // Prevent the default link behavior
                $(this).hide(); // Hide the read less link
                $('.main-text.para-2').hide(); // Hide the second paragraph
                $('.read-more-link').show(); // Show the read more link
            });
}