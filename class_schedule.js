/*
Class schedule page: resets the schedule tabs and opens the first one.
Clears Webflow's current/active classes on .schedule_tab-button and .w-tab-pane,
then marks the first tab and pane as selected.
*/

  const tabs = document.querySelectorAll('.schedule_tab-button');
  const panes = document.querySelectorAll('.w-tab-pane');

  if (tabs.length > 0 && panes.length > 0) {
    tabs.forEach((tab) => tab.classList.remove('w--current'));
    panes.forEach((pane) => pane.classList.remove('w--tab-active'));

    // Activate FIRST tab (index 0)
    tabs[0].classList.add('w--current');
    panes[0].classList.add('w--tab-active');
  }