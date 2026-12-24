/*
Purpose: Public /summer-catalog grade circles, descriptions, and prev/next navigation.

Brief Logic: Loads class levels from the class API, fills grade/semester labels,
and wires the grade/semester selects plus prev/next circle navigation.

Are there any dependent JS files: bdc-auth.js (window.BDC_API, bdcFetch)
*/
(function () {
  function catalogItems() {
    return Array.prototype.slice.call(
      document.querySelectorAll(".circle-container.class-catalog")
    );
  }

  function gradeNumber(item) {
    var gradeEl = item && item.querySelector(".grade-num");
    return gradeEl ? parseInt(gradeEl.textContent.trim(), 10) : NaN;
  }

  function setActiveLink(link) {
    document.querySelectorAll(".prev-link, .next-link").forEach(function (navLink) {
      navLink.classList.remove("active");
    });
    link.classList.add("active");
  }

  function navigate(direction) {
    var activeItem = document.querySelector(".circle-container.class-catalog.active");
    if (!activeItem) return;

    var allItems = catalogItems();
    var activeGradeNumber = gradeNumber(activeItem);
    var targetGradeNumber = activeGradeNumber;

    if (direction === "prev") {
      targetGradeNumber = activeGradeNumber - 1;
      // Wrap from the first circle back to the last
      if (targetGradeNumber < 1) targetGradeNumber = allItems.length;
    } else if (direction === "next") {
      targetGradeNumber = activeGradeNumber + 1;
      if (targetGradeNumber > allItems.length) targetGradeNumber = 1;
    }

    var targetItem = allItems.find(function (item) {
      return gradeNumber(item) === targetGradeNumber;
    });
    if (!targetItem) return;

    allItems.forEach(function (item) {
      item.classList.remove("active");
    });
    targetItem.classList.add("active");

    document.querySelectorAll('[id^="description-div"]').forEach(function (descriptionDiv) {
      descriptionDiv.style.display = "none";
    });

    var newActiveGradeNumber = gradeNumber(targetItem);
    var matchingDescriptionDiv = document.querySelector(
      '[id^="description-div"][grade-description="' + newActiveGradeNumber + '"]'
    );

    if (matchingDescriptionDiv) {
      var gradeMainText = (targetItem.querySelector(".grade_main-text") || {}).textContent || "";
      var gradeSubText = (targetItem.querySelector(".grade_sub-text") || {}).textContent || "";
      var semesterText = (targetItem.querySelector(".semester-text") || {}).textContent || "";
      var headerTextElement = matchingDescriptionDiv.querySelector(".header-text");
      if (headerTextElement) {
        headerTextElement.textContent =
          gradeMainText.trim() + ", " + gradeSubText.trim() + " - " + semesterText.trim();
      }
      matchingDescriptionDiv.style.display = "block";
    }

    // Live markup uses both hyphen and underscore class names on the bottom label
    document
      .querySelectorAll(".active-class_text-div, .active-class_text_div.bottom")
      .forEach(function (div) {
        div.style.display = "none";
      });

    var gradeTopDiv = targetItem.querySelector(".grade_top-div");
    var gradeBottomDiv = targetItem.querySelector(".grade_bottom-div");
    var activeTextDiv = targetItem.querySelector(".active-class_text-div");
    var activeTextDivBottom = targetItem.querySelector(".active-class_text-div.bottom");

    if (gradeTopDiv && gradeTopDiv.style.display === "flex" && activeTextDiv) {
      activeTextDiv.style.display = "block";
    }
    if (gradeBottomDiv && gradeBottomDiv.style.display === "flex" && activeTextDivBottom) {
      activeTextDivBottom.style.display = "block";
    }
  }

  function initNavigation() {
    // Other pages do not have these circles, so skip quietly if the file is loaded site-wide
    if (!catalogItems().length) return;

    document.querySelectorAll(".prev-link").forEach(function (prevLink) {
      prevLink.addEventListener("click", function (event) {
        event.preventDefault();
        setActiveLink(prevLink);
        navigate("prev");
      });
    });

    document.querySelectorAll(".next-link").forEach(function (nextLink) {
      nextLink.addEventListener("click", function (event) {
        event.preventDefault();
        setActiveLink(nextLink);
        navigate("next");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNavigation);
  } else {
    initNavigation();
  }
})();

function addOrdinalSuffix(num) {
    return `${num}th`;
}

// Function to update the UI with the fetched grade
function updateGradeText(selectedGrade) {
    const circleContainers = document.querySelectorAll('.circle-container.class-catalog');
    const gradeNumber = parseInt(selectedGrade.split(' ')[0]);

    function setGradeText(container, gradeWithSuffix) {
        const gradeTopText = container.querySelector('.grade_top-div .grade_main-text');
        const gradeBottomText = container.querySelector('.grade_bottom-div .grade_main-text');
        if (gradeTopText) gradeTopText.textContent = `${gradeWithSuffix} Grader`;
        if (gradeBottomText) gradeBottomText.textContent = `${gradeWithSuffix} Grader`;
    }

    let activeGradeNum = null;
    let activeIndex = null; // Variable to store the index of the active container
    const descriptionDivs = document.querySelectorAll('#description-div');

    circleContainers.forEach((container, index) => {
        const gradeNumElement = container.querySelector('.inner-circle .grade-num');
        const gradeNum = gradeNumElement.getAttribute('grade-num');
        const activeClassTextDiv = container.querySelector('.active-class_text-div');
        const activeClassTextDivBottom = container.querySelector('.active-class_text-div.bottom');
        const gradeTopDiv = container.querySelector('.grade_top-div');
        const gradeBottomDiv = container.querySelector('.grade_bottom-div');

        container.classList.remove('active');
        if (activeClassTextDiv) activeClassTextDiv.style.display = 'none';
        if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'none';

        let gradeWithSuffix = addOrdinalSuffix(gradeNumber);

        if (selectedGrade === '5th grade' || selectedGrade === '6th grade') {
            if (gradeNum === '1') {
                setGradeText(container, gradeWithSuffix);
                container.classList.add('active');
                activeGradeNum = gradeNum;
                activeIndex = index; // Store the index of the active container
                if (gradeTopDiv) gradeTopDiv.style.display = 'flex';
                if (gradeBottomDiv) gradeBottomDiv.style.display = 'none';
                if (activeClassTextDiv && gradeTopDiv.style.display === 'flex') {
                    activeClassTextDiv.style.display = 'block';
                }
            } else if (gradeNum === '2') {
                setGradeText(container, gradeWithSuffix);
                if (gradeTopDiv) gradeTopDiv.style.display = 'none';
                if (gradeBottomDiv) gradeBottomDiv.style.display = 'flex';
                if (activeClassTextDivBottom && gradeBottomDiv.style.display === 'flex') {
                    activeClassTextDivBottom.style.display = 'none';
                }
            } else if (['3', '4', '5', '6'].includes(gradeNum)) {
                setGradeText(container, gradeWithSuffix);
            }
        } else if (selectedGrade === '7th grade' || selectedGrade === '8th grade') {
            if (['1', '2'].includes(gradeNum)) {
                if (gradeTopDiv) gradeTopDiv.style.display = 'none';
                if (gradeBottomDiv) gradeBottomDiv.style.display = 'none';
            } else if (gradeNum === '3') {
                setGradeText(container, gradeWithSuffix);
                container.classList.add('active');
                activeGradeNum = gradeNum;
                activeIndex = index; // Store the index of the active container
                if (gradeTopDiv && gradeTopDiv.style.display === 'flex') {
                    if (activeClassTextDiv) activeClassTextDiv.style.display = 'block';
                } else if (gradeBottomDiv && gradeBottomDiv.style.display === 'flex') {
                    if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'block';
                }
            } else if (['4', '5', '6', '7', '8'].includes(gradeNum)) {
                setGradeText(container, gradeWithSuffix);
            }
        }
    });

    // Debugging output for activeIndex
    console.log('Final activeIndex:', activeIndex);

    // Update the description divs based on the active index
      descriptionDivs.forEach((descriptionDiv, index) => {
        if (index === activeIndex) {
            const activeCircleContainer = circleContainers[index];

            if (activeCircleContainer) {
                const gradeHeader = activeCircleContainer.querySelector('.grade_top_div');
                if (gradeHeader) {
                    const gradeMainText = gradeHeader.querySelector('.grade_main-text');
                    const gradeSubText = gradeHeader.querySelector('.grade_sub-text');
                    const semesterText = gradeHeader.querySelector('.semester-text');

                    console.log('Grade Main Text:', gradeMainText?.textContent.trim() || '');
                    console.log('Grade Sub Text:', gradeSubText?.textContent.trim() || '');
                    console.log('Semester Text:', semesterText?.textContent.trim() || '');

                    const combinedText = `${gradeMainText.textContent}, ${gradeSubText.textContent} - ${semesterText.textContent}`;
                    descriptionDiv.querySelector('.grade-header-text').textContent = combinedText;

                    console.log('Updated header text:', descriptionDiv.querySelector('.grade-header-text')?.textContent);
                } else {
                    console.warn('Grade top div not found in active circle container.');
                }
            } else {
                console.warn('Active circle container not found.');
            }

            descriptionDiv.style.display = 'block';
            console.log("Description div displayed");
        } else {
            descriptionDiv.style.display = 'none';
        }
    });


    // Increment grade numbers after the active container
    incrementGradeNumbersAfterActive(circleContainers);
}

function incrementGradeNumbersAfterActive(circleContainers) {
    // Find the index of the active container
    let activeIndex = Array.from(circleContainers).findIndex(container => container.classList.contains('active'));

    if (activeIndex === -1) {
        console.log('No active container found');
        return; // No active container found
    }

    // Get the grade number from the active container's text content
    let currentGradeNumber = parseInt(circleContainers[activeIndex].querySelector('.grade_main-text').textContent.split(' ')[0]);

    console.log('Active Index:', activeIndex);
    console.log('Starting Grade Number:', currentGradeNumber);

    let gradeNumber = currentGradeNumber;
    let isFallSemester = true; // Start with fall semester

    circleContainers.forEach((container, index) => {
        const gradeTopText = container.querySelector('.grade_top-div .grade_main-text');
        const gradeBottomText = container.querySelector('.grade_bottom-div .grade_main-text');

        if (index >= activeIndex) { // Start incrementing grade after the 2nd container after active
            if (isFallSemester) {
                if (gradeTopText) {
                    gradeTopText.textContent = `${gradeNumber}th Grader`;
                }
                if (gradeBottomText) {
                    gradeBottomText.textContent = `${gradeNumber}th Grader`;
                }

                console.log(`Set Fall semester grade: ${gradeNumber} for index ${index}`);
                
                isFallSemester = false; // Next container will be winter/spring
            } else {
                if (gradeTopText) {
                    gradeTopText.textContent = `${gradeNumber}th Grader`;
                }
                if (gradeBottomText) {
                    gradeBottomText.textContent = `${gradeNumber}th Grader`;
                }

                console.log(`Set Winter/Spring semester grade: ${gradeNumber} for index ${index}`);
                
                isFallSemester = true; // Next container will be fall
                gradeNumber++; // Increment the grade number after winter/spring
            }
        } else {
            // No changes for the first two containers after the active one
            console.log(`Skipping grade change for index ${index}`);
        }
    });
}



// Function to fetch and update class level text
function fetchAndUpdateActiveClassText() {
    // getClassLevel lives on class-service; scheduler returns 403 and no CORS header
    const apiUrl = `${window.BDC_API.class}getClassLevel`;

    bdcFetch(apiUrl)
        .then(response => {
            if (!response.ok) throw new Error(`Network response was not ok: ${response.statusText}`);
            return response.json();
        })
        .then(data => {
            console.log("API Response:", data);

            // Helper function to update elements
            const updateElements = (container, matchedItem, selectors) => {
                selectors.forEach(([selector, content]) => {
                    const element = container.querySelector(selector);
                    if (element) element.textContent = matchedItem[content] || '';
                });
            };

            // Hide all .active-class_text-div and .active-class_text-div.bottom elements
            document.querySelectorAll('.circle-container.class-catalog').forEach(container => {
                const activeClassTextDiv = container.querySelector('.active-class_text-div');
                const activeClassTextDivBottom = container.querySelector('.active-class_text-div.bottom');
                if (activeClassTextDiv) activeClassTextDiv.style.display = 'none';
                if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'none';
            });

            // Process circle-container elements
            document.querySelectorAll('.circle-container.class-catalog').forEach(container => {
                const gradeNum = parseInt(container.querySelector('.grade-num')?.textContent.trim(), 10);
                const matchedItem = data.find(item => parseInt(item.classLevelOrder, 10) === gradeNum);

                if (matchedItem) {
                    // Update the content for the matched item
                    updateElements(container, matchedItem, [
                        ['.grade_top-div .grade_sub-text', 'classLevelName'],   // Top div subtext
                        ['.grade_bottom-div .grade_sub-text', 'classLevelName'] // Bottom div subtext
                    ]);

                    // Determine if this container should be shown as active
                    const gradeTopDiv = container.querySelector('.grade_top-div');
                    const gradeBottomDiv = container.querySelector('.grade_bottom-div');
                    const activeClassTextDiv = container.querySelector('.active-class_text-div');
                    const activeClassTextDivBottom = container.querySelector('.active-class_text-div.bottom');

                    // Show the active-class_text-div if this container is active
                    if (container.classList.contains('active')) {
                        if (gradeTopDiv && gradeTopDiv.style.display === 'flex') {
                            if (activeClassTextDiv) activeClassTextDiv.style.display = 'block';
                        } else if (gradeBottomDiv && gradeBottomDiv.style.display === 'flex') {
                            if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'block';
                        }
                    }
                } else {
                    console.warn(`No matching classLevelOrder found for grade number: ${gradeNum}`);
                }
            });
            // Process description-div elements
            document.querySelectorAll('#description-div').forEach(descriptionDiv => {
                const gradeDescription = parseInt(descriptionDiv.getAttribute('grade-description'), 10);
                const matchedItem = data.find(item => parseInt(item.classLevelOrder, 10) === gradeDescription);

                if (matchedItem) {
                    updateElements(descriptionDiv, matchedItem, [
                        ['.description', 'description'],
                        ['.w-richtext', 'accomplishments'],
                        ['.description-2', 'description2']
                    ]);

                    // Update the register button
                    const registerButton = descriptionDiv.querySelector(`[reg-button="${gradeDescription}"]`);
                    if (registerButton) registerButton.setAttribute('href', matchedItem.registerLink);
                    else console.warn(`No registration button found with reg-button="${gradeDescription}".`);
                } else {
                    console.warn(`No matching classLevelOrder found for grade-description: ${gradeDescription}`);
                }
            });
        })
        .catch(error => {
            console.error('Fetch error:', error);
        });
}

// Function to handle the select field change
function handleSelectChange() {
    // Function logic here
    const gradeSelect = document.getElementById('grade');
    gradeSelect.addEventListener('change', function() {
        const selectedGrade = this.value;
        updateGradeText(selectedGrade);
        fetchAndUpdateActiveClassText(); // Fetch and update class level name based on selected grade
    });
}

// Function to update the semester text
function updateSemesterText(container, selectedSemester) {
    // Function logic here
    const semesterTopText = container.querySelector('.grade_top-div .semester-text');
    const semesterBottomText = container.querySelector('.grade_bottom-div .semester-text');

    if (semesterTopText || semesterBottomText) {
        semesterTopText.textContent = selectedSemester;
        semesterBottomText.textContent = selectedSemester;
    }
}

// Function to alternate semester text for containers after the active container
function alternateSemesterText(activeContainer, selectedSemester) {
    // Function logic here
     // Get all circle containers
     const circleContainers = document.querySelectorAll('.circle-container.class-catalog');

     // Find the index of the active container
     let activeIndex = Array.from(circleContainers).indexOf(activeContainer);
 
     // Define semester labels to alternate between in lowercase
     const semesterOptions = ['fall', 'winter/spring'];
 
     // Determine starting index for alternating based on the selected semester
     let startIndex = semesterOptions.indexOf(selectedSemester.toLowerCase());
 
     // Fallback if startIndex is -1
     if (startIndex === -1) {
         startIndex = 0; // Default to 'fall'
         console.warn(`Invalid semester selected: ${selectedSemester}. Defaulting to 'fall'.`);
     }
 
     // Debugging logs
     console.log('Active Index:', activeIndex);
     console.log('Selected Semester:', selectedSemester);
     console.log('Start Index:', startIndex);
 
     // Update the remaining containers with alternating semesters
     circleContainers.forEach((container, index) => {
         if (index > activeIndex) { // This ensures we start after the active container
             // Alternate between "fall" and "winter/spring" for containers after the active one
             let alternatingSemester = semesterOptions[(startIndex + (index - activeIndex)) % 2];

             // Update semester text in the container
             updateSemesterText(container, alternatingSemester);
         }
     });
}

// Utility function to get URL query parameters
function getQueryParam(param) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(param);
}

// Utility function to update URL query parameters
function updateQueryParam(param, value) {
    const url = new URL(window.location);
    url.searchParams.set(param, value);
    window.history.replaceState(null, null, url.toString());
}

// Utility function to update URL parameters for grade and semester
function updateURLParams(grade, semester) {
    updateQueryParam('grade', grade);
    updateQueryParam('semester', semester);
}

// Function to adjust the initial display based on grade numbers
function adjustInitialDisplayBasedOnGradeNumbers() {
    // Function logic here
    document.querySelectorAll('.circle-container').forEach(function(container) {
        const gradeNumElement = container.querySelector('.grade-num');
        if (gradeNumElement) {
            const gradeNum = parseInt(gradeNumElement.textContent.trim());

            const bottomDiv = container.querySelector('.grade_bottom-div');
            const topDiv = container.querySelector('.grade_top-div');

            // Checking if gradeNum is even or odd and adjusting display
            if (gradeNum % 2 === 0) {
                if (bottomDiv && topDiv) {
                    bottomDiv.style.display = 'flex';
                    topDiv.style.display = 'none';
                }
            } else {
                if (topDiv && bottomDiv) {
                    topDiv.style.display = 'flex';
                    bottomDiv.style.display = 'none';
                }
            }
        }
    });
}

// Function to handle semester select change
function handleSemesterSelectChange() {
    const semesterSelect = document.getElementById('semester');
    if (semesterSelect) {
        semesterSelect.addEventListener('change', function () {
            const selectedSemester = this.value; // Get the selected semester option value

            // Find the active circle container
            const activeCircleContainer = document.querySelector('.circle-container.active');

            if (activeCircleContainer) {
                // Update semester text in the active container
                updateSemesterText(activeCircleContainer, selectedSemester);

                // Call the function to alternate semester text for the remaining containers
                alternateSemesterText(activeCircleContainer, selectedSemester);

                // Extract the necessary text for the active container
                const gradeMainText = activeCircleContainer.querySelector('.grade_main-text')?.textContent.trim() || '';
                const gradeSubText = activeCircleContainer.querySelector('.grade_sub-text')?.textContent.trim() || '';
                const semesterText = selectedSemester;

                // Update the gradeHeaderText in the description div that corresponds to the active circle container
                const activeGradeNum = activeCircleContainer.querySelector('.inner-circle .grade-num')?.getAttribute('grade-num');
                const descriptionDivs = document.querySelectorAll('#description-div');
                descriptionDivs.forEach(descriptionDiv => {
                    const gradeDescription = descriptionDiv.getAttribute('grade-description');
                    if (gradeDescription === activeGradeNum) {
                        const gradeHeaderText = descriptionDiv.querySelector('.grade-header-text');

                        // Format the gradeHeaderText using the extracted values
                        gradeHeaderText.textContent = `${gradeMainText}, ${gradeSubText} - ${semesterText}`;

                        // Show the corresponding description div
                        descriptionDiv.style.display = 'block';
                    } else {
                        descriptionDiv.style.display = 'none';
                    }
                });
            } else {
                console.warn('No active circle container found.');
            }
        });
    }
}

// Function to handle grade select change
function handleGradeSelectChange() {
    const gradeSelect = document.getElementById('grade');
    const semesterSelect = document.getElementById('semester');
    if (gradeSelect) {
        gradeSelect.addEventListener('change', function () {
            const grade = this.value;
            const semester = semesterSelect.value;
            updateGradeText(grade);
            updateURLParams(grade, semester);
        });
    }
}

// Function to handle circle-container clicks
function handleCircleContainerClicks() {
     document.querySelectorAll('.circle-container').forEach(function(container) {
      container.addEventListener('click', function() {
          // Remove active class from all circle containers
          document.querySelectorAll('.circle-container').forEach(function(c) {
              c.classList.remove('active');

              // Hide active-class_text-div for all containers
              const activeClassTextDiv = c.querySelector('.active-class_text-div');
              const activeClassTextDivBottom = c.querySelector('.active-class_text-div.bottom');
              if (activeClassTextDiv) activeClassTextDiv.style.display = 'none';
              if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'none';
          });

          // Add active class to the clicked container
          container.classList.add('active');

          // Show the active-class_text-div for the clicked container based on gradeTopDiv or gradeBottomDiv
          const gradeTopDiv = container.querySelector('.grade_top-div');
          const gradeBottomDiv = container.querySelector('.grade_bottom-div');
          const activeClassTextDiv = container.querySelector('.active-class_text-div');
          const activeClassTextDivBottom = container.querySelector('.active-class_text-div.bottom');

          if (gradeTopDiv && gradeTopDiv.style.display === 'flex') {
              if (activeClassTextDiv) activeClassTextDiv.style.display = 'block';
          } else if (gradeBottomDiv && gradeBottomDiv.style.display === 'flex') {
              if (activeClassTextDivBottom) activeClassTextDivBottom.style.display = 'block';
          }

          // Extract the text from the active circle container
          const gradeMainText = container.querySelector('.grade_main-text')?.textContent.trim() || '';
          const gradeSubText = container.querySelector('.grade_sub-text')?.textContent.trim() || '';
          const semesterText = container.querySelector('.semester-text')?.textContent.trim() || '';

          // Debugging the extracted text
          console.log('Grade Main Text:', gradeMainText);
          console.log('Grade Sub Text:', gradeSubText);
          console.log('Semester Text:', semesterText);

          // Update the gradeHeaderText in the description div that corresponds to the active circle container
          const activeGradeNum = container.querySelector('.inner-circle .grade-num')?.getAttribute('grade-num');
          const descriptionDivs = document.querySelectorAll('#description-div');
          descriptionDivs.forEach(descriptionDiv => {
              const gradeDescription = descriptionDiv.getAttribute('grade-description');
              if (gradeDescription === activeGradeNum) {
                  const gradeHeaderText = descriptionDiv.querySelector('.grade-header-text');

                  // Format the gradeHeaderText using the extracted values
                  gradeHeaderText.textContent = `${gradeMainText}, ${gradeSubText} - ${semesterText}`;

                  // Show the corresponding description div
                  descriptionDiv.style.display = 'block';
              } else {
                  descriptionDiv.style.display = 'none';
              }
          });
           // Call incrementGradeNumbersAfterActive with updated list of circle containers
            const circleContainers = document.querySelectorAll('.circle-container');
            incrementGradeNumbersAfterActive(circleContainers);
      });
  });
}

function bootSummerCatalogPage() {
    // Other pages do not have these circles
    if (!document.querySelector('.circle-container.class-catalog')) return;
    if (!window.BDC_API || !window.BDC_API.class) {
        console.error('summer-catalog.js needs window.BDC_API.class from bdc-auth.js');
        return;
    }

    // Initialize fetching class level data and handle select change
    fetchAndUpdateActiveClassText();
    handleSelectChange();
    adjustInitialDisplayBasedOnGradeNumbers();
    
    // Set up event listeners
    handleSemesterSelectChange();
    handleGradeSelectChange();
    handleCircleContainerClicks();

    // Fetch grade and semester from the URL if available
    let grade = getQueryParam('grade');
    let semester = getQueryParam('semester');
    console.log("Url Grade:", grade, "Url Semester:", semester);

    // If grade or semester is found in the URL, update the select fields
    const gradeSelect = document.getElementById('grade');
    const semesterSelect = document.getElementById('semester'); // Assuming there's a select field for semester

    if (grade) {
        grade = grade.toLowerCase();
        console.log("Updated Grade:", grade);
        gradeSelect.value = grade;
        updateGradeText(grade); // Call updateGradeText() after the page has loaded
    } else {
        updateQueryParam('grade', gradeSelect.value); // Default to the current grade select value
    }

    if (semester) {
        console.log("Updated Semester:", semester);
        semesterSelect.value = semester;
    } else {
        updateQueryParam('semester', semesterSelect.value); // Default to the current semester select value
    }

    if (grade && semester) {
        gradeSelect.value = grade;
        semesterSelect.value = semester;

        // Find the active circle container
        const activeCircleContainer = document.querySelector('.circle-container.active');

        if (activeCircleContainer) {
            // Update semester text in the active container
            updateSemesterText(activeCircleContainer, semester);

            // Call the function to alternate semester text for the remaining containers
            alternateSemesterText(activeCircleContainer, semester);
        } else {
            console.warn('No active circle container found.');
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSummerCatalogPage);
} else {
    bootSummerCatalogPage();
}
