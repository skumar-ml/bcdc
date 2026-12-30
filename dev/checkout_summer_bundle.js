/*

Purpose: Full checkout experience for summer bundle programs with session selection, location filtering, supplementary program upsells, and Stripe payment integration.

Brief Logic: Fetches summer session data and supplementary programs from API. Displays session list with checkboxes, handles location selection, manages supplementary program selection, calculates totals with discounts, and processes payment through Stripe checkout URL.

Are there any dependent JS files: bdc-auth.js (early student profiles, optional)

*/


/**
 * 	
 * @param name - HTML element name
 * @param className - HTML element class attribute
 * @param idName - HTML element id attribute
 */
// Helper function to create a DOM element with optional class and ID
function creEl(name, className, idName) {
	var el = document.createElement(name);
	if (className) {
		el.className = className;
	}
	if (idName) {
		el.setAttribute("id", idName)
	}
	return el;
}

// Email Validation
function isValidEmail(email) {
	return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email);
}

function validateEmailInput(emailInput) {
	if (!emailInput) return;

	var email = emailInput.value.trim().toLowerCase();
	emailInput.setCustomValidity("");

	if (email && !isValidEmail(email)) {
		emailInput.setCustomValidity("Please enter a valid email address");
	}
}

function initEmailValidation() {
	var emailInputs = document.querySelectorAll(
		'#Student-Email, input[data-ms-member="email"], input[type="email"]'
	);

	if (emailInputs.length === 0) {
		return;
	}

	var formsBound = new WeakSet();

	emailInputs.forEach(function (emailInput) {
		emailInput.addEventListener("input", function () {
			validateEmailInput(emailInput);
		});

		var form = emailInput.closest("form");
		if (form && !formsBound.has(form)) {
			formsBound.add(form);
			form.addEventListener("submit", function (e) {
				emailInputs.forEach(validateEmailInput);

				if (!form.checkValidity()) {
					e.preventDefault();
					form.reportValidity();
				}
			});
		}
	});
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", initEmailValidation);
} else {
	initEmailValidation();
}

class CheckOutWebflow {
	$sessionData = [];
	$checkoutData = "";
	$suppPro = [];
	$selectedProgram = [];
	$backRestoreTs = 0;
	$locationSelectionBound = false;
	// Becomes true the first time the user toggles an upsell checkbox. Until then
	// the visible price in the cart sidebar / payment area is NOT rewritten —
	// we leave the initial Webflow CMS-rendered price untouched. All internal
	// state (#totalAmount hidden input, #suppProIds, $selectedProgram) still
	// tracks the core program from page load; only the on-screen price waits
	// for an actual user interaction before updating.
	_upsellInteracted = false;
	// True after the parent picks a saved student card/dropdown (Edit Student Profile).
	_editingExistingStudent = false;
	// Initializes the checkout process with API URL and member data
	constructor(apiBaseUrl, memberData) {
		this.baseUrl = apiBaseUrl;
		this.memberData = memberData;
		// Dollars from getSummerSessionDetails achPrice/cardPrice (cents / 100).
		this._catalogAchDollars = 0;
		this._catalogCardDollars = 0;
		// Wipe stale checkout localStorage if the user just came back from a
		// successful Stripe payment (referrer = /payment-confirmation). Must
		// run before any localStorage reads so the form doesn't prefill old
		// data.
		this._clearStaleCheckoutAfterPayment();
		this.renderPortalData();
		this.displaySupplementaryProgram();
		this.updatePriceForCardPayment();
		this._bindAddToCartDelegated();
	}

	// Merges partial checkout state into localStorage without wiping existing keys
	updateCheckOutData(checkoutData) {
		try {
			var localCheckoutData = localStorage.getItem('checkOutData');
			if (checkoutData != null && localCheckoutData != null) {
				checkoutData = {
					...JSON.parse(localCheckoutData),
					...checkoutData
				};
			}
			localStorage.setItem('checkOutData', JSON.stringify(checkoutData));
			this.persistSummerCart();
		} catch (e) {
			console.warn('Failed to merge checkOutData:', e);
		}
	}

	// Webflow CMS embeds program names as HTML, so "&" arrives as "&amp;".
	decodeHtmlEntities(value) {
		if (value == null || value === "") return value;
		return String(value)
			.replace(/&amp;/g, "&")
			.replace(/&#38;/g, "&")
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'");
	}

	// Keeps the latest summer checkout available for the header cart.
	// checkOutData is still the active checkout and can be replaced by semester.
	persistSummerCart() {
		try {
			var raw = localStorage.getItem('checkOutData');
			if (!raw) return;
			var data = JSON.parse(raw);
			if (!data || data.levelId || !(data.programId || data.summerSessionId || data.label)) return;
			if (data.label) {
				var decodedLabel = this.decodeHtmlEntities(data.label);
				if (decodedLabel !== data.label) {
					data.label = decodedLabel;
					localStorage.setItem('checkOutData', JSON.stringify(data));
				}
			}
			data.cartType = 'summer';
			data.checkoutPath = window.location.pathname;
			if (!data.createdOn) data.createdOn = new Date().toISOString();
			localStorage.setItem('summerCartData', JSON.stringify(data));
		} catch (e) {
			console.warn('Failed to save summer cart:', e);
		}
	}

	// Clear stale per-checkout localStorage when the user returns to this page
	// from a successful Stripe payment. The Stripe success URL points to
	// /payment-confirmation, while the cancel URL points back here with
	// returnType=back, so referrer-based detection won't false-trigger on
	// cancellation. Other localStorage keys (parent/UTM/referral/memberstack
	// etc.) are intentionally left untouched.
	_clearStaleCheckoutAfterPayment() {
		try {
			var referrer = document.referrer || "";
			var query = new URLSearchParams(window.location.search);
			var cameFromConfirmation = referrer.indexOf("/payment-confirmation") !== -1;
			var isCancelReturn = query.get("returnType") === "back";
			if (cameFromConfirmation && !isCancelReturn) {
				localStorage.removeItem("checkOutData");
				localStorage.removeItem("checkOutBasicData");
				localStorage.removeItem("summerCartData");
			}
		} catch (e) {
			console.warn("Failed to clear stale checkout localStorage:", e);
		}
	}

	// Displays summer session data with checkboxes
	displaySessionsData(data) {
		var summerSessionData = data.summerSessionData || [];
		// Parent first, then leaf id — keeps Session 1 full-block next to its one-week leaves.
		summerSessionData.sort((a, b) => {
			var aParent = a.parentSummerSessionId != null ? Number(a.parentSummerSessionId) : Number(a.summerSessionId);
			var bParent = b.parentSummerSessionId != null ? Number(b.parentSummerSessionId) : Number(b.summerSessionId);
			if (aParent !== bParent) return aParent - bParent;
			return Number(a.summerSessionId) - Number(b.summerSessionId);
		});
		// Leaves sometimes have no inventory caps — borrow the parent's open locations so they stay selectable.
		var locationsBySessionId = {};
		summerSessionData.forEach(function (item) {
			locationsBySessionId[item.summerSessionId] = Array.isArray(item.location) ? item.location : [];
		});
		summerSessionData.forEach(function (item) {
			var locs = Array.isArray(item.location) ? item.location : [];
			var hasSpot = locs.some(function (loc) { return loc && loc.leftSpot > 0; });
			if (hasSpot) return;
			var parentId = item.parentSummerSessionId;
			if (parentId == null || parentId === "") return;
			var parentLocs = locationsBySessionId[parentId] || [];
			if (parentLocs.length) {
				item.location = parentLocs.slice();
			}
		});
		this.$sessionData = summerSessionData;
		// Getting main dom elment object to add summer session list with checkbox
		var sessionList = document.getElementById('checkout_session_data');
		var $this = this
		sessionList.innerHTML = "";
		if (summerSessionData.length > 0) {
			// filter summer inventory empty left spots: hide session only when ALL locations have no spots
			summerSessionData = summerSessionData.filter((item) => {
				var locs = Array.isArray(item.location) ? item.location : [];
				return locs.some((i) => i && i.leftSpot > 0);
			})

			summerSessionData.forEach((sData, i) => {
				// Getting single summer session  list
				var sList = this.createSessionList(sData, i);
				sessionList.appendChild(sList);
			})
		}
	}
	// Creates a single summer session list item with a checkbox
	createSessionList(sessionProData, i) {
		var coreProductContainer = creEl('div', 'core-session-container core-product-container'+ (i ? ' margin-top' : ''));
		var $this = this;

		// Creating checkbox for summer list
		var coreCheckbox = creEl('div', 'core-checkbox');
		var wCheckbox = creEl('label', 'checkbox-field w-checkbox')
		var checkboxS = creEl('input', 'w-checkbox-input core-checkbox suppCheckbox');
		checkboxS.type = "radio";
		checkboxS.name = "checkbox";
		if (!i) {
			//this.updateLocation(sessionProData);
		}
		checkboxS.value = sessionProData.summerSessionId;
		checkboxS.setAttribute('data-name', 'Checkbox')
		checkboxS.addEventListener('change', function () {
			var locationSessionError = document.getElementById('locationSessionError');
			if (locationSessionError) locationSessionError.style.display = 'none';
			document.querySelectorAll('.core-session-container.core-product-container').forEach(function (card) {
				card.classList.remove('core-product-selected');
			});
			coreProductContainer.classList.add('core-product-selected');
			// Session pick is real user intent. The program price does not change.
			$this._upsellInteracted = true;
			$this.updateLocation(sessionProData);
			var sessionTitle = sessionProData.displaySessionName
				|| (sessionProData.parentSummerSessionId != null && sessionProData.parentSessionName
					? sessionProData.parentSessionName
					: sessionProData.summerSessionName)
				|| '';
			sessionTitle = String(sessionTitle);
			var arrowAt = sessionTitle.search(/\s*→\s*/);
			if (arrowAt > 0) sessionTitle = sessionTitle.slice(0, arrowAt).trim();
			$this.updateCheckOutData({
				summerSessionId: sessionProData.summerSessionId,
				sessionName: sessionTitle,
				sessionStartDate: sessionProData.startDate,
				sessionEndDate: sessionProData.endDate
			});

		});
		coreProductContainer.addEventListener('click', function (event) {
			if (event.target && event.target.tagName === 'INPUT') {
				return;
			}
			if (!checkboxS.checked) {
				checkboxS.checked = true;
				checkboxS.dispatchEvent(new Event('change', { bubbles: true }));
			}
		});
		wCheckbox.appendChild(checkboxS)
		var spantext = creEl('span', 'core-checkbox-label w-form-label')
		wCheckbox.appendChild(spantext)
		coreCheckbox.appendChild(wCheckbox)

		// Creating heading for summer session heading
		var coreProductTitle = creEl('div', 'core-product-title')
		var h1 = creEl('h1', 'core-product-title-text')
		// displaySessionName already includes "Session 1 → Public Speaking & Leadership (MS)".
		var sessionTitle = sessionProData.displaySessionName
			|| (sessionProData.parentSummerSessionId != null && sessionProData.parentSessionName
				? sessionProData.parentSessionName
				: sessionProData.summerSessionName)
			|| '';
		sessionTitle = String(sessionTitle);
		var arrowAt = sessionTitle.search(/\s*→\s*/);
		if (arrowAt > 0) sessionTitle = sessionTitle.slice(0, arrowAt).trim();
		h1.textContent = sessionTitle;
		var div = creEl('div', 'core-product-title-subtext')
		const startDate = new Date(sessionProData.startDate)
		const endDate = new Date(sessionProData.endDate)
		const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
		div.innerHTML = month[startDate.getMonth()]  + ' ' + startDate.getDate() + ', ' + startDate.getFullYear() + ' - ' + month[endDate.getMonth()] + ' ' + endDate.getDate() + ', ' + endDate.getFullYear();

		coreProductTitle.prepend(h1, div)

		coreProductContainer.prepend(coreProductTitle, coreCheckbox)

		return coreProductContainer;
	}
	// Updates the displayed locations based on session selection
	updateLocation(sessionData) {

		var location = sessionData.location;
		var fortLeeContainer = document.getElementById('fortLeeContainer');
		var GlenRockContainer = document.getElementById('GlenRockContainer');
		var LivingstonContainer = document.getElementById('LivingstonContainer');
		var whitePlainsContainer = document.getElementById('whitePlainsContainer');
		var next_page_2 = document.getElementById('next_page_2');
		GlenRockContainer.style.display = "none";
		fortLeeContainer.style.display = "none";
		LivingstonContainer.style.display = "none";
		whitePlainsContainer.style.display = "none";
		next_page_2.style.display = 'block';
		if (this.memberData.programId == '102') {
			var findFortLee = location.filter((i) => i.locationId == 2 && i.leftSpot > 0)
			var findGlenRock = location.filter((i) => i.locationId == 1 && i.leftSpot > 0)
			var findLivingston = location.filter((i) => i.locationId == 4 && i.leftSpot > 0)
			var findWhitePlains = location.filter((i) => i.locationId == 6 && i.leftSpot > 0)
			if (findFortLee.length == 2) {
				fortLeeContainer.style.display = "flex"
			}
			if (findGlenRock.length == 2) {
				GlenRockContainer.style.display = "flex"
			}
			if (findLivingston.length == 2) {
				LivingstonContainer.style.display = "flex"
			}
			if (findWhitePlains.length == 2) {
				whitePlainsContainer.style.display = "flex"
			}
			if (findFortLee.length != 2 && findGlenRock.length != 2 && findLivingston.length != 2 && findWhitePlains.length != 2) {
				next_page_2.style.display = 'none';
				document.querySelector('.cart-location-container').style.display = "none";
			}else{
				document.querySelector('.cart-location-container').style.display = "block";
			}

		} else {
			var findFortLee = location.find((i) => i.locationId == 2 && i.programId == this.memberData.programId && i.leftSpot > 0)
			if (findFortLee != undefined) {
				fortLeeContainer.style.display = "flex"
			}
			var findGlenRock = location.find((i) => i.locationId == 1 && i.programId == this.memberData.programId && i.leftSpot > 0)

			if (findGlenRock != undefined) {
				GlenRockContainer.style.display = "flex"
			}

			var findLivingston = location.find((i) => i.locationId == 4 && i.programId == this.memberData.programId && i.leftSpot > 0)

			if (findLivingston != undefined) {
				LivingstonContainer.style.display = "flex"
			}
			var findWhitePlains = location.find((i) => i.locationId == 6 && i.programId == this.memberData.programId && i.leftSpot > 0)

			if (findWhitePlains != undefined) {
				whitePlainsContainer.style.display = "flex"
			}
			if (findFortLee == undefined && findGlenRock == undefined && findLivingston == undefined && findWhitePlains == undefined) {
				next_page_2.style.display = 'none';
				document.querySelector('.cart-location-container').style.display = "none";
			}else{
				document.querySelector('.cart-location-container').style.display = "block";
			}
		}
		this.clearHiddenLocationSelection();
		this.syncLocationContainerSelection();
	}
	// Returns the canonical mapping between location radios and container cards
	getLocationSelectionMappings() {
		return [
			{ containerId: 'fortLeeContainer', radioId: 'fort_lee_location' },
			{ containerId: 'GlenRockContainer', radioId: 'glen_rock_location' },
			{ containerId: 'LivingstonContainer', radioId: 'livingston_location' },
			{ containerId: 'whitePlainsContainer', radioId: 'white_plains_location' }
		];
	}
	// Adds/removes selected class on location containers based on checked radio
	syncLocationContainerSelection() {
		this.getLocationSelectionMappings().forEach(function (map) {
			var container = document.getElementById(map.containerId);
			var radio = document.getElementById(map.radioId);
			if (!container || !radio) {
				return;
			}
			container.classList.toggle('core-product-selected', !!radio.checked);
		});
	}
	// Clears a checked location when its container is hidden for the selected session
	clearHiddenLocationSelection() {
		var selectedRadio = document.querySelector('input[name = radio]:checked');
		if (!selectedRadio) {
			return;
		}
		var selectedMapping = this.getLocationSelectionMappings().find(function (map) {
			return map.radioId === selectedRadio.id;
		});
		if (!selectedMapping) {
			return;
		}
		var selectedContainer = document.getElementById(selectedMapping.containerId);
		if (!selectedContainer || selectedContainer.style.display === "none") {
			selectedRadio.checked = false;
		}
	}
	// Makes full location container clickable and keeps UI state in sync
	setupLocationContainerSelection() {
		if (this.$locationSelectionBound) {
			this.clearHiddenLocationSelection();
			this.syncLocationContainerSelection();
			return;
		}
		var $this = this;
		this.getLocationSelectionMappings().forEach(function (map) {
			var container = document.getElementById(map.containerId);
			var radio = document.getElementById(map.radioId);
			if (!container || !radio) {
				return;
			}
			container.addEventListener('click', function (event) {
				if (event.target && event.target.tagName === 'INPUT') {
					$this.syncLocationContainerSelection();
					return;
				}
				if (!radio.checked) {
					radio.checked = true;
					radio.dispatchEvent(new Event('change', { bubbles: true }));
				}
				$this.syncLocationContainerSelection();
			});
			radio.addEventListener('change', function () {
				$this.syncLocationContainerSelection();
			});
		});
		this.$locationSelectionBound = true;
		this.clearHiddenLocationSelection();
		this.syncLocationContainerSelection();
	}
	// Validates the user for a specific program (e.g., Level 2A) via API
	async validateUserForProgram() {
		var studentFirstName = document.getElementById('Student-First-Name');
		var studentLastName = document.getElementById('Student-Last-Name');
		var data = {
			"firstName": studentFirstName.value,
			"lastName": studentLastName.value,
			"memberId": this.memberData.memberId,
		}
		const rawResponse = await bdcFetch(`${window.BDC_API.class}validateUserForProgram`, {
			method: 'POST',
			headers: {
				'Accept': 'application/json',
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(data)
		});
		const content = await rawResponse.json();
		return content;
	}
	// Formats a number with commas
	numberWithCommas(x) {
		return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	}
	// Fetches data from the specified API endpoint
	async fetchData(endpoint, baseUrl) {
		try {
			baseUrl = baseUrl || this.baseUrl;
			const response = await bdcFetch(`${baseUrl}${endpoint}`);
			if (!response.ok) {
				throw new Error('Network response was not ok');
			}
			const data = await response.json();
			return data;
		} catch (error) {
			console.error('Error fetching data:', error);
			throw error;
		}
	}
	// Checkout student dropdown API lives on the b4z5gqv2xj gateway (not the summer baseUrl).
	getCheckoutStudentProfilesBaseUrl() {
		return window.BDC_API.reporting;
	}
	// The dropdown and the Choose Student cards both need this list. Share one
	// in-flight request so checkout does not call the API twice.
	loadCheckoutStudentProfiles() {
		if (this._checkoutStudentProfilesPromise) {
			return this._checkoutStudentProfilesPromise;
		}
		var $this = this;
		var auth = window.BDCAuth;
		// Reuse the request bdc-auth.js started in <head>; older bdc-auth falls back
		var request = auth && auth.loadCheckoutProfiles
			? auth.loadCheckoutProfiles(this.memberData.memberId, function (fresh) {
				$this._checkoutStudentProfilesPromise = Promise.resolve($this.normalizeCheckoutStudentProfiles(fresh));
				$this.updateOldStudentList();
				$this.renderCheckoutStudentProfileCards();
			})
			: this.fetchData(
				"getCheckoutStudentProfiles/" + this.memberData.memberId,
				this.getCheckoutStudentProfilesBaseUrl()
			);
		// A failure stays shared too: this runs once per page and starts before sessions load
		this._checkoutStudentProfilesPromise = request.then(function (response) {
			return $this.normalizeCheckoutStudentProfiles(response);
		});
		return this._checkoutStudentProfilesPromise;
	}
	// Normalize getCheckoutStudentProfiles payload; API has no parentEmail — use account email.
	normalizeCheckoutStudentProfiles(response) {
		var list = response;
		// Payload may arrive raw, under data, or under students
		if (response && Array.isArray(response.data)) {
			list = response.data;
		} else if (response && Array.isArray(response.students)) {
			list = response.students;
		}
		if (!Array.isArray(list)) {
			return [];
		}
		var parentEmail = (this.memberData && this.memberData.email) || "";
		// Backfill missing fields so the form prefill always has safe values
		return list.map(function (item) {
			if (!item || !item.studentName) {
				return item;
			}
			return {
				...item,
				studentEmail: item.studentEmail || "",
				studentGrade: item.studentGrade || item.grade || "",
				school: item.school || "",
				gender: item.gender || "",
				prevStudent: item.prevStudent || "",
				parentEmail: item.parentEmail || parentEmail,
			};
		});
	}
	// Toggles between the "pick a saved student" dropdown and the "create a new
	// student" form based on whether getCheckoutStudentProfiles returned any data.
	_toggleStudentProfileUI(hasStudents) {
		var dropdownWrapper = document.querySelector('.student-dropdown-wapper');
		var createAccountWrapper = document.querySelector('.create-account-wapper');
		if (dropdownWrapper) {
			dropdownWrapper.style.display = hasStudents ? 'block' : 'none';
		}
		if (createAccountWrapper) {
			createAccountWrapper.style.display = hasStudents ? 'none' : 'flex';
		}
		if (!hasStudents) {
			var formHeading = document.getElementById('form-heading');
			if (formHeading) {
				formHeading.textContent = 'Create New Student Profile';
			}
		}
	}
	// Clears the student form and switches the UI into "create new student"
	// mode when the user picks "+ Create New Student" from the saved-profiles
	// dropdown instead of an existing student.
	_resetStudentFormForNewStudent() {
		localStorage.removeItem('checkOutBasicData');
		this._editingExistingStudent = false;
		var studentFirstName = document.getElementById('Student-First-Name');
		var studentLastName = document.getElementById('Student-Last-Name');
		var studentEmail = document.getElementById('Student-Email');
		var studentGrade = document.getElementById('Student-Grade');
		var studentSchool = document.getElementById('Student-School');
		var studentGender = document.getElementById('Student-Gender');
		var prevStudent = document.getElementById('prevStudent-2');
		if (studentFirstName) studentFirstName.value = '';
		if (studentLastName) studentLastName.value = '';
		if (studentEmail) studentEmail.value = '';
		if (studentGrade) studentGrade.value = '';
		if (studentSchool) studentSchool.value = '';
		if (studentGender) studentGender.value = '';
		if (prevStudent) prevStudent.value = '';

		document.querySelectorAll('.selected-student-heading').forEach(function (el) {
			el.textContent = 'Already have a student registered?';
		});
		this._setSelectedStudentText('Search and select from your existing students instead.');
		var formHeading = document.getElementById('form-heading');
		if (formHeading) {
			formHeading.textContent = 'Create New Student Profile';
		}
	}
	// Fetch saved student profiles and build the styled dropdown; prefill form on select
	async updateOldStudentList() {
		const selectBox = document.getElementById("existing-students");
		if (!selectBox) {
			return;
		}
		var $this = this;
		// Build the styled dropdown up front (before the API call) so the control
		// holds its final height while data loads — stops the form from shifting
		// down once the API response swaps the native select for the custom UI.
		this.createCustomSelectDisplay(selectBox, []);
		var displayText = selectBox.parentElement.querySelector('.custom-select-display-text');
		try {
			// Pull this member's saved students from the shared checkout profiles request
			var data = await this.loadCheckoutStudentProfiles();
			// No saved students: disable the dropdown with a hint, show "create new student" instead
			if (data == "No data Found" || !Array.isArray(data) || data.length == 0) {
				selectBox.disabled = true;
				selectBox.innerHTML = '<option value="">No previous students found</option>';
				if (displayText) {
					displayText.textContent = "No previous students found";
				}
				$this._toggleStudentProfileUI(false);
				return;
			}
			// Saved students found: show the dropdown, hide the "create new student" form
			$this._toggleStudentProfileUI(true);
			// Drop nameless entries, dedupe by studentName, then sort alphabetically
			data = data.filter(i => i.studentName != null && i.studentName != undefined && i.studentName != "");
			const filterData = data
				.filter(
					(item, index, self) =>
						index === self.findIndex((obj) => obj.studentName === item.studentName)
				)
				.sort(function (a, b) {
					return a.studentName.trim().localeCompare(b.studentName.trim());
				});
			// Reset native select and seed the placeholder option
			selectBox.innerHTML = "";
			const defaultOption = document.createElement("option");
			defaultOption.value = "";
			defaultOption.textContent = "Select Student Name";
			selectBox.appendChild(defaultOption);
			// Keep the source list on the element for the custom dropdown
			selectBox._filterData = filterData;
			// Build native options, value = index into filterData
			filterData.forEach((item, index) => {
				const option = document.createElement("option");
				var itemGrade = item.studentGrade || item.grade || "";
				option.value = index;
				option.textContent = item.studentName;
				option.setAttribute("data-student-name", item.studentName);
				option.setAttribute("data-student-grade", itemGrade);
				selectBox.appendChild(option);
			});
			// On selection, shape the profile and prefill the student form
			selectBox.addEventListener("change", function (event) {
				if (event.target.value === "") {
					return;
				}
				var selected = filterData[event.target.value];
				if (!selected) {
					return;
				}
				var nameParts = (selected.studentName || "").trim().split(/\s+/);
				var data = {
					studentEmail: selected.studentEmail || "",
					parentEmail: selected.parentEmail || ($this.memberData && $this.memberData.email) || "",
					firstName: nameParts[0] || "",
					lastName: nameParts.slice(1).join(" ") || "",
					grade: selected.studentGrade || selected.grade || "",
					school: selected.school || "",
					gender: selected.gender || "",
					prevStudent: selected.prevStudent ? selected.prevStudent : "",
				};
				localStorage.setItem("checkOutBasicData", JSON.stringify(data));
				// Legacy dropdown pick is still an existing profile — same prevStudent=Yes rule.
				$this._editingExistingStudent = true;
				$this.updateBasicData('old_student');
				var selectedGrade = selected.studentGrade || selected.grade || "";
				$this._markStudentSelected((selected.studentName || "") + (selectedGrade ? " (" + selectedGrade + ")" : ""));
			});
		} catch (error) {
			console.error("Error fetching API data:", error);
			selectBox.innerHTML = '<option value="">Student Details not available</option>';
			if (displayText) {
				displayText.textContent = "Student Details not available";
			}
			$this._toggleStudentProfileUI(false);
		}
	}
	// getCheckoutStudentProfiles, clones the design's .student-radio-option
	// template once per profile, and reveals #choose-student-card only when
	// there's data to show. Caller is expected to keep the page loader visible
	// while this is in flight (see renderPortalData).
	async renderCheckoutStudentProfileCards() {
		var $this = this;
		// Default copy for the "Selected Student" summary block, shown until
		// the user actually picks a profile (radio card or legacy dropdown).
		document.querySelectorAll('.selected-student-heading').forEach(function (el) {
			el.textContent = 'Already have a student registered?';
		});
		this._setSelectedStudentText('Search and select from your existing students instead.');

		var chooseStudentCard = document.getElementById('choose-student-card');
		var scopeRoot = chooseStudentCard || document;
		var templateOption = scopeRoot.querySelector('.student-radio-option') || document.querySelector('.student-radio-option');
		if (!templateOption) {
			return;
		}
		var template = templateOption.cloneNode(true);
		var listParent = templateOption.parentElement;
		// Remove design-time placeholder rows before rendering live data
		listParent.querySelectorAll('.student-radio-option').forEach(function (el) {
			el.remove();
		});

		try {
			// Reuse the same in-flight profiles request as the dropdown.
			var profiles = (await this.loadCheckoutStudentProfiles())
				.filter(function (item) { return item && item.studentName; });

			if (profiles.length === 0) {
				if (chooseStudentCard) chooseStudentCard.style.display = 'none';
				document.querySelectorAll('.selected-student-card').forEach(function (el) {
					el.style.display = 'none';
				});
				// Nothing to choose from — send the user straight into the create-new form.
				$this._showCheckoutFormWrapper('Create New Student Profile');
				return;
			}

			this._checkoutStudentProfiles = profiles;
			this._markRestoredFamilyStudent();

			var countEl = scopeRoot.querySelector('.saved-student-count') || document.querySelector('.saved-student-count');
			if (countEl) {
				countEl.textContent = /\(\d+\)/.test(countEl.textContent)
					? countEl.textContent.replace(/\(\d+\)/, '(' + profiles.length + ')')
					: countEl.textContent + ' (' + profiles.length + ')';
			}

			profiles.forEach(function (profile, index) {
				var row = template.cloneNode(true);
				var radio = row.querySelector('input[type="radio"]');
				var label = row.querySelector('.student-option');
				var grade = profile.studentGrade || '';
				if (label) {
					var studentNameText = document.createTextNode((profile.studentName || '') + ' ');
					label.textContent = '';
					label.appendChild(studentNameText);
					if (grade) {
						var gradeSpan = document.createElement('span');
						gradeSpan.className = 'label-grade';
						gradeSpan.textContent = '(' + grade + ')';
						label.appendChild(gradeSpan);
					}
				}
				if (radio) {
					var oldId = radio.id;
					var newId = 'existing-student-option-' + index;
					radio.id = newId;
					radio.name = 'existing-student-option';
					radio.value = index;
					radio.checked = false;
					if (oldId) {
						var relatedLabel = row.querySelector('label[for="' + oldId + '"]');
						if (relatedLabel) relatedLabel.setAttribute('for', newId);
					}
					radio.addEventListener('change', function () {
						$this._selectExistingStudentProfile(profile);
					});
				}
				row.addEventListener('click', function (event) {
					if (event.target && event.target.tagName === 'INPUT') {
						return;
					}
					if (radio && !radio.checked) {
						radio.checked = true;
						radio.dispatchEvent(new Event('change', { bubbles: true }));
					}
				});
				listParent.appendChild(row);
			});

			if (chooseStudentCard) chooseStudentCard.style.display = 'block';
		} catch (error) {
			console.error('Error fetching checkout student profiles:', error);
			if (chooseStudentCard) chooseStudentCard.style.display = 'none';
		}
	}
	// Prefills the student form from a saved profile and switches the form
	// into "edit" mode.
	_selectExistingStudentProfile(profile) {
		var grade = profile.studentGrade || profile.grade || '';
		var displayLabel = (profile.studentName || '') + (grade ? ' (' + grade + ')' : '');

		// Checkout API rejects same-family student emails unless prevStudent=Yes.
		this._editingExistingStudent = true;
		this._showCheckoutFormWrapper('Edit Student Profile');
		this._markStudentSelected(displayLabel);
		this._syncOldDropdownSelection(profile);

		try {
			var studentFirstName = document.getElementById('Student-First-Name');
			var studentLastName = document.getElementById('Student-Last-Name');
			var studentEmail = document.getElementById('Student-Email');
			var studentGrade = document.getElementById('Student-Grade');
			var studentSchool = document.getElementById('Student-School');
			var studentGender = document.getElementById('Student-Gender');
			var prevStudent = document.getElementById('prevStudent-2');

			var nameParts = (profile.studentName || '').trim().split(/\s+/);
			var firstName = nameParts[0] || '';
			var lastName = nameParts.slice(1).join(' ');

			if (studentFirstName) studentFirstName.value = firstName;
			if (studentLastName) studentLastName.value = lastName;
			if (studentEmail) studentEmail.value = profile.studentEmail || '';
			if (studentSchool) studentSchool.value = profile.school || '';
			if (studentGender) studentGender.value = profile.gender || '';
			if (prevStudent) prevStudent.value = 'Yes';

			if (studentGrade && grade) {
				var wantGrade = String(grade).trim().toLowerCase();
				var matchedGrade = Array.prototype.find.call(studentGrade.options, function (opt) {
					return opt.value.trim().toLowerCase() === wantGrade;
				});
				if (matchedGrade) studentGrade.value = matchedGrade.value;
			}

			localStorage.setItem('checkOutBasicData', JSON.stringify({
				studentEmail: profile.studentEmail || '',
				firstName: firstName,
				lastName: lastName,
				grade: grade,
				school: profile.school || '',
				gender: profile.gender || '',
				prevStudent: 'Yes',
			}));
		} catch (error) {
			console.error('Error prefilling student form from selected profile:', error);
		}
	}
	// Updates the "Selected Student" summary text, used by both the new
	// radio-card list and the legacy dropdown picker.
	_setSelectedStudentText(text) {
		document.querySelectorAll('.selected-student-text').forEach(function (el) {
			el.textContent = text;
		});
	}
	// Marks a student as picked: flips the summary heading to "Selected
	// Student" and fills in the picked name/grade line.
	_markStudentSelected(text) {
		document.querySelectorAll('.selected-student-heading').forEach(function (el) {
			el.textContent = 'Selected Student';
		});
		this._setSelectedStudentText(text);
	}
	// Keeps the legacy #existing-students dropdown (and its custom display)
	// in sync when a profile is picked from the new radio-card list.
	_syncOldDropdownSelection(profile) {
		var selectBox = document.getElementById('existing-students');
		if (!selectBox || !Array.isArray(selectBox._filterData)) {
			return;
		}
		var wantName = (profile.studentName || '').trim().toLowerCase();
		var matchIndex = selectBox._filterData.findIndex(function (item) {
			return (item.studentName || '').trim().toLowerCase() === wantName;
		});
		if (matchIndex === -1) {
			return;
		}
		selectBox.selectedIndex = matchIndex + 1; // +1 for the "Select Student Name" placeholder option
		selectBox.dispatchEvent(new Event('change'));
	}
	// Reveals the student-details form wrapper and hides the choose-student
	// card, updating the section heading to match the current mode.
	_showCheckoutFormWrapper(headingText) {
		var chooseStudentCard = document.getElementById('choose-student-card');
		if (chooseStudentCard) chooseStudentCard.style.display = 'none';
		document.querySelectorAll('.checkout-form-wapper').forEach(function (el) {
			el.style.display = 'block';
		});
		var heading = document.getElementById('form-heading');
		if (heading) heading.textContent = headingText;
	}
	// Updates the "Selected Student" summary text, used by both the new
	// radio-card list and the legacy dropdown picker.
	_setSelectedStudentText(text) {
		document.querySelectorAll('.selected-student-text').forEach(function (el) {
			el.textContent = text;
		});
	}
	// Marks a student as picked: flips the summary heading to "Selected
	// Student" and fills in the picked name/grade line.
	_markStudentSelected(text) {
		document.querySelectorAll('.selected-student-heading').forEach(function (el) {
			el.textContent = 'Selected Student';
		});
		this._setSelectedStudentText(text);
	}
	// Keeps the legacy #existing-students dropdown (and its custom display)
	// in sync when a profile is picked from the new radio-card list.
	_syncOldDropdownSelection(profile) {
		var selectBox = document.getElementById('existing-students');
		if (!selectBox || !Array.isArray(selectBox._filterData)) {
			return;
		}
		var wantName = (profile.studentName || '').trim().toLowerCase();
		var matchIndex = selectBox._filterData.findIndex(function (item) {
			return (item.studentName || '').trim().toLowerCase() === wantName;
		});
		if (matchIndex === -1) {
			return;
		}
		selectBox.selectedIndex = matchIndex + 1; // +1 for the "Select Student Name" placeholder option
		selectBox.dispatchEvent(new Event('change'));
	}
	// Reveals the student-details form wrapper and hides the choose-student
	// card, updating the section heading to match the current mode.
	_showCheckoutFormWrapper(headingText) {
		var chooseStudentCard = document.getElementById('choose-student-card');
		if (chooseStudentCard) chooseStudentCard.style.display = 'none';
		document.querySelectorAll('.checkout-form-wapper').forEach(function (el) {
			el.style.display = 'block';
		});
		var heading = document.getElementById('form-heading');
		if (heading) heading.textContent = headingText;
	}
	// Clears the student form for a brand-new profile.
	_resetForCreateNewStudent() {
		this._editingExistingStudent = false;
		var studentFirstName = document.getElementById('Student-First-Name');
		var studentLastName = document.getElementById('Student-Last-Name');
		var studentEmail = document.getElementById('Student-Email');
		var studentGrade = document.getElementById('Student-Grade');
		var studentSchool = document.getElementById('Student-School');
		var studentGender = document.getElementById('Student-Gender');
		var prevStudent = document.getElementById('prevStudent-2');
		if (studentFirstName) studentFirstName.value = '';
		if (studentLastName) studentLastName.value = '';
		if (studentEmail) studentEmail.value = '';
		if (studentGrade) studentGrade.value = '';
		if (studentSchool) studentSchool.value = '';
		if (studentGender) studentGender.value = '';
		if (prevStudent) prevStudent.value = '';
		localStorage.removeItem('checkOutBasicData');
		this._showCheckoutFormWrapper('Create New Student Profile');
	}
	// Wires the "+ Create New Student" card to open an empty student form.
	_bindCreateStudentContainerClick() {
		var createStudentContainer = document.querySelector('.create-student-container');
		if (!createStudentContainer || createStudentContainer._createStudentBound) {
			return;
		}
		createStudentContainer._createStudentBound = true;
		var $this = this;
		createStudentContainer.addEventListener('click', function () {
			$this._resetForCreateNewStudent();
		});
	}
	// Inject the custom-select CSS once so layout stays stable even if the
	// Webflow page lacks these rules: native select is removed from flow and
	// the open options panel floats as an overlay so nothing below it shifts.
	_ensureCustomSelectStyles() {
		if (document.getElementById('custom-select-shift-fix')) {
			return;
		}
		var style = document.createElement('style');
		style.id = 'custom-select-shift-fix';
		style.textContent =
			'.custom-select-display-wrapper{position:relative;}' +
			'.custom-select-hidden{display:none !important;}' +
			'.custom-select-dropdown{position:absolute;top:100%;left:0;right:0;z-index:50;}' +
			'.custom-select-dropdown:not(.show){display:none;}' +
			'.custom-select-option-default{pointer-events:none;cursor:default;opacity:0.6;}' +
			'.custom-select-option.custom-select-option-create{cursor:pointer;transition:background-color 0.15s ease;}' +
			'.custom-select-option.custom-select-option-create:hover{background-color:#efe3e4;box-shadow:0 1px 3px rgba(0,0,0,0.12);}';
		document.head.appendChild(style);
	}
	// Build a styled select UI over the native #existing-students select
	createCustomSelectDisplay(selectBox, filterData) {
		// Guarantee shift-proof styles regardless of Webflow page CSS
		this._ensureCustomSelectStyles();
		// Drop any previously built wrapper so re-render stays clean
		const existingWrapper = selectBox.parentElement.querySelector('.custom-select-display-wrapper');
		if (existingWrapper) {
			existingWrapper.remove();
		}

		// Wrapper around the native select and the styled UI
		const wrapper = document.createElement('div');
		wrapper.className = 'custom-select-display-wrapper';

		// Box that shows the current selection
		const displayDiv = document.createElement('div');
		displayDiv.className = 'custom-select-display';

		// Selected value text
		const textContainer = document.createElement('span');
		textContainer.className = 'custom-select-display-text';

		// Open/close arrow
		const arrowIcon = document.createElement('span');
		arrowIcon.className = 'custom-select-arrow';
		arrowIcon.innerHTML = '▼';

		// Styled options container
		const dropdownOptions = document.createElement('div');
		dropdownOptions.className = 'custom-select-dropdown';

		// Hide native select but keep it for form submission
		selectBox.className = (selectBox.className ? selectBox.className + ' ' : '') + 'custom-select-hidden';

		// Move native select inside the wrapper and add styled UI
		const parent = selectBox.parentElement;
		parent.insertBefore(wrapper, selectBox);
		wrapper.appendChild(selectBox);
		wrapper.appendChild(displayDiv);
		displayDiv.appendChild(textContainer);
		displayDiv.appendChild(arrowIcon);
		wrapper.appendChild(dropdownOptions);

		// Build label HTML for an option, wrapping the grade in a .label-grade
		const createOptionHTML = (option) => {
			const studentName = option.getAttribute('data-student-name') || option.textContent;
			const studentGrade = option.getAttribute('data-student-grade');
			return studentGrade
				? `${studentName} <span class="label-grade">(${studentGrade})</span>`
				: studentName;
		};

		// Divider line 
		const createOptionDivider = () => {
			const hr = document.createElement('hr');
			hr.style.border = '0';
			hr.style.borderTop = '1px solid #E5E7EB';
      hr.style.marginTop = '2px';
			return hr;
		};

		// Render the styled option rows from the native options
		const buildDropdownOptions = () => {
			dropdownOptions.innerHTML = '';

			// Default placeholder row — display only, not selectable from the dropdown
			const defaultOptionDiv = document.createElement('div');
			defaultOptionDiv.className = 'custom-select-option custom-select-option-default';
			defaultOptionDiv.textContent = 'Select Student Name';
			defaultOptionDiv.setAttribute('aria-disabled', 'true');
			dropdownOptions.appendChild(defaultOptionDiv);
			dropdownOptions.appendChild(createOptionDivider());

			// One row per student option
			for (let i = 1; i < selectBox.options.length; i++) {
				const option = selectBox.options[i];
				const optionDiv = document.createElement('div');
				optionDiv.className = 'custom-select-option';
				optionDiv.innerHTML = createOptionHTML(option);
				optionDiv.setAttribute('data-value', option.value);

				optionDiv.addEventListener('click', function () {
					selectBox.selectedIndex = parseInt(this.getAttribute('data-value')) + 1;
					selectBox.dispatchEvent(new Event('change'));
					toggleDropdown();
					var formHeading = document.getElementById('form-heading');
					if (formHeading) {
						formHeading.textContent = 'Edit Student Profile';
					}
				});

				dropdownOptions.appendChild(optionDiv);
			}

			// Trailing "Create New Student" row: resets the select back to the
			// placeholder and switches the form into create mode instead of
			// prefilling from a saved profile.
			dropdownOptions.appendChild(createOptionDivider());
			const createNewDiv = document.createElement('div');
			createNewDiv.className = 'custom-select-option custom-select-option-create';
			createNewDiv.textContent = '+ Create New Student';
			createNewDiv.addEventListener('click', function () {
				selectBox.selectedIndex = 0;
				selectBox.dispatchEvent(new Event('change'));
				toggleDropdown();
				this._resetStudentFormForNewStudent();
			}.bind(this));
			dropdownOptions.appendChild(createNewDiv);
		};

		// Open/close the styled dropdown
		const toggleDropdown = () => {
			const isOpen = dropdownOptions.classList.contains('show');
			if (isOpen) {
				dropdownOptions.classList.remove('show');
				arrowIcon.classList.remove('rotated');
			} else {
				buildDropdownOptions();
				dropdownOptions.classList.add('show');
				arrowIcon.classList.add('rotated');
			}
		};

		// Sync the display box with the native select value
		const updateDisplay = () => {
			const selectedOption = selectBox.options[selectBox.selectedIndex];
			if (selectedOption && selectedOption.value !== '') {
				textContainer.innerHTML = createOptionHTML(selectedOption);
				displayDiv.classList.remove('custom-select-display-placeholder');
			} else {
				textContainer.textContent = 'Select Student Name';
				displayDiv.classList.add('custom-select-display-placeholder');
			}
		};

		// Toggle on display click
		displayDiv.addEventListener('click', function (e) {
			e.stopPropagation();
			toggleDropdown();
		});

		// Close when clicking outside the wrapper
		document.addEventListener('click', function (e) {
			if (!wrapper.contains(e.target)) {
				dropdownOptions.classList.remove('show');
				arrowIcon.classList.remove('rotated');
			}
		});

		// Keep display in sync on native change
		selectBox.addEventListener('change', updateDisplay);

		// Initial paint
		updateDisplay();
	}
	// Shows the shared checkout warning banner (e.g. STUDENT_EMAIL_IS_PARENT).
	// Webflow ships a static subtitle ("Please edit the existing profile instead");
	// replace the title and clear that subtitle so the API copy is the only text.
	showWarningMessage(message) {
		var currentEl = document.querySelector('.warning-message-wapper');
		if (!currentEl) {
			return;
		}
		if (!this._warningTemplate) {
			this._warningTemplate = currentEl.cloneNode(true);
		}
		var clone = this._warningTemplate.cloneNode(true);
		var titleEl = clone.querySelector('.warning-message-text');
		if (titleEl) {
			titleEl.textContent = message;
		} else {
			clone.textContent = message;
		}
		// Drop the canned Webflow subtitle so it does not contradict Edit Profile.
		clone.querySelectorAll('.warning-contentwapper .dm-sans').forEach(function (el) {
			el.textContent = '';
			el.style.display = 'none';
		});
		currentEl.parentNode.replaceChild(clone, currentEl);
		clone.style.display = 'flex';
	}
	_savedCheckoutStudentProfiles() {
		if (Array.isArray(this._checkoutStudentProfiles) && this._checkoutStudentProfiles.length) {
			return this._checkoutStudentProfiles;
		}
		var selectBox = document.getElementById('existing-students');
		if (selectBox && Array.isArray(selectBox._filterData)) {
			return selectBox._filterData;
		}
		return [];
	}
	_studentEmailMatchesSavedProfile(email) {
		var want = String(email || '').trim().toLowerCase();
		if (!want) return false;
		return this._savedCheckoutStudentProfiles().some(function (profile) {
			return String((profile && (profile.studentEmail || profile.email)) || '').trim().toLowerCase() === want;
		});
	}
	_markRestoredFamilyStudent() {
		var emailEl = document.getElementById('Student-Email');
		if (!emailEl || !this._studentEmailMatchesSavedProfile(emailEl.value)) {
			return;
		}
		// Page-load restore can refill a student already in the family with prevStudent=No.
		this._editingExistingStudent = true;
		var prevStudent = document.getElementById('prevStudent-2');
		if (prevStudent) prevStudent.value = 'Yes';
	}
	_studentFormMissingRequired() {
		var ids = ['Student-First-Name', 'Student-Last-Name', 'Student-Email', 'Student-Grade', 'Student-School', 'Student-Gender', 'prevStudent-2'];
		for (var i = 0; i < ids.length; i++) {
			var el = document.getElementById(ids[i]);
			if (!el || String(el.value || '').trim() === '') return true;
		}
		return false;
	}
	// prevStudent must be Yes when editing a saved profile, or same-family email 400s.
	_resolvePrevStudentValue() {
		var prevStudent = document.getElementById('prevStudent-2');
		var raw = prevStudent && prevStudent.value != null ? String(prevStudent.value).trim() : '';
		if (this._editingExistingStudent) {
			if (prevStudent && raw.toLowerCase() !== 'yes') {
				prevStudent.value = 'Yes';
			}
			return 'Yes';
		}
		var heading = document.getElementById('form-heading');
		var headingText = heading && heading.textContent ? heading.textContent.trim() : '';
		if (/edit student profile/i.test(headingText)) {
			if (prevStudent) prevStudent.value = 'Yes';
			return 'Yes';
		}
		var emailEl = document.getElementById('Student-Email');
		// Restored checkout of a student already in the family still looks like a new student.
		if (this._studentEmailMatchesSavedProfile(emailEl && emailEl.value)) {
			this._editingExistingStudent = true;
			if (prevStudent) prevStudent.value = 'Yes';
			return 'Yes';
		}
		return raw;
	}
	// Pull a readable message from JSON object, JSON string, or empty 5xx bodies.
	_checkoutErrorMessage(responseText) {
		if (responseText == null) {
			return "Something went wrong. Please try again.";
		}
		if (typeof responseText === 'string') {
			var trimmed = responseText.trim();
			return trimmed || "Something went wrong. Please try again.";
		}
		if (responseText.message) return String(responseText.message);
		if (responseText.detail) {
			return typeof responseText.detail === 'string'
				? responseText.detail
				: JSON.stringify(responseText.detail);
		}
		if (responseText.error) return String(responseText.error);
		return "Something went wrong. Please try again.";
	}
	hideWarningMessage() {
		var warningEl = document.querySelector('.warning-message-wapper');
		if (!warningEl) {
			return;
		}
		warningEl.style.display = 'none';
	}
	// Initiates the Stripe payment process by calling an API to get checkout URLs.
	// Returns a Promise<boolean> resolving true only when the API call succeeds,
	// so callers can block navigation to the next step until it settles.
	initializeStripePayment() {
		this.hideWarningMessage();
		var studentFirstName = document.getElementById('Student-First-Name');
		var studentLastName = document.getElementById('Student-Last-Name');
		var studentEmail = document.getElementById('Student-Email');
		var studentGrade = document.getElementById('Student-Grade');
		var studentSchool = document.getElementById('Student-School');
		var studentGender = document.getElementById('Student-Gender');
		var prevStudentValue = this._resolvePrevStudentValue();
		// Empty Create New Student must not hit checkoutUrlForSummer.
		if (this._studentFormMissingRequired()) {
			this.showWarningMessage('Please fill in the student details before continuing.');
			return Promise.resolve(false);
		}
		var requestAchAmount = this.getCheckoutRequestAmount();
		// Core card cents come from Mongo cardPrice, not a second (ACH+0.30)/0.971 pass.
		var requestCardAmount = this._cardDollarsFromAchTotal(requestAchAmount, 1);
		
		//Utm Source
		let localUtmSource = localStorage.getItem("utm_source");
		
		// next_page_1 owns this step; next_page_2 is session select — only touch what exists.
		var processingBtn = document.getElementById('next_page_1') || document.getElementById('next_page_2');
		if (processingBtn) {
			processingBtn.innerHTML = "Processing...";
			processingBtn.style.pointerEvents = "none";
		}
		
		// Prod = bergendebate.com, staging = webflow.io — pick from current page
		var SITE_HOST = window.location.origin;
		var cancelUrl = new URL(SITE_HOST + window.location.pathname);
		// Always enforce returnType for Stripe cancel-back flow
		cancelUrl.searchParams.set('returnType', 'back');
		var data = {
			"email": this.memberData.email,
			"studentEmail": studentEmail.value,
			"firstName": studentFirstName.value,
			"lastName": studentLastName.value,
			"grade": studentGrade.value,
			"label": this.memberData.programName,
			"school": studentSchool.value,
			"gender": studentGender.value,
			"prevStudent": prevStudentValue,
			// "locationId": (fort_lee_location.checked) ? 2 : 1,
			// "summerSessionId": parseInt(summerSessionId),
			"programId": this.memberData.programId,
			// Stripe success lands on this host's payment-confirmation page
			"successUrl": SITE_HOST + "/payment-confirmation?type=Summer&programName=" + this.memberData.programName,
			//"successUrl":"https://www.bergendebate.com/members/"+this.webflowMemberId,
			"cancelUrl": cancelUrl.href,
			"memberId": this.memberData.memberId,
			"achAmount": Math.round(parseFloat(requestAchAmount || 0) * 100),
			"cardAmount": Math.round(parseFloat(requestCardAmount || 0) * 100),
			"utm_source": (localUtmSource != null) ? localUtmSource : "null"
		}
		// Enroll the selected session. Stripe still bills the program ACH/card price.
		var checkedSession = document.querySelector('input[name = checkbox]:checked');
		if (checkedSession && checkedSession.value) {
			data.summerSessionId = parseInt(checkedSession.value, 10);
		}

		var $this = this;
		function resetProcessingBtn() {
			if (processingBtn) {
				processingBtn.innerHTML = "Next";
				processingBtn.style.pointerEvents = "auto";
			}
		}
		return new Promise(function (resolve) {
			bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForSummer`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(data)
			}).then(function (response) {
				return response.text().then(function (rawText) {
					var responseText;
					try {
						responseText = JSON.parse(rawText);
					} catch (e) {
						responseText = rawText;
					}

					// API error (e.g. 400 STUDENT_EMAIL_IS_PARENT) — surface message, keep user on this step.
					if (response.status >= 400 || (responseText && responseText.success === false)) {
						$this.showWarningMessage($this._checkoutErrorMessage(responseText));
						resetProcessingBtn();
						resolve(false);
						return;
					}

					// success or a checkoutId — a null 200 body used to stop Next with no message.
					if (responseText && (responseText.success || responseText.checkoutId)) {

						$this.$checkoutData = responseText;

						//Storing data in local storage
						data.checkoutData = responseText
						data.createdOn = new Date().toISOString();
						data.checkoutPath = window.location.pathname;
						data.cartType = "summer";
						localStorage.setItem("checkOutData", JSON.stringify(data));
						$this.persistSummerCart();

						resetProcessingBtn();
						resolve(true);
						return;
					}

					$this.showWarningMessage($this._checkoutErrorMessage(responseText));
					resetProcessingBtn();
					resolve(false);
				});
			}).catch(function () {
				$this.showWarningMessage("Something went wrong. Please try again.");
				resetProcessingBtn();
				resolve(false);
			});
		});
	}

	// Updates student data in the database after location and session selection
	updateStudentDataInDB(){
		let checkOutData = localStorage.getItem('checkOutData')
		if(checkOutData == undefined){
			return true
		}
		var locationId = document.querySelector('input[name = radio]:checked').value;
		var summerSessionId = document.querySelector('input[name = checkbox]:checked').value;
		
		//Payment button
		var ach_payment = document.getElementById('ach_payment');
		var card_payment = document.getElementById('card_payment');
		var paylater_payment = document.getElementById('paylater_payment');
		ach_payment.innerHTML = "Processing..."
		ach_payment.disabled = true;
		ach_payment.pointerEvents = "none";
		card_payment.innerHTML = "Processing..."
		card_payment.disabled = true;
		card_payment.pointerEvents = "none";
		paylater_payment.innerHTML = "Processing..."
		paylater_payment.disabled = true;
		paylater_payment.pointerEvents = "none";
		
		checkOutData = JSON.parse(checkOutData)
		var data = {
			"checkoutId": checkOutData.checkoutData.checkoutId,
			"locationId": parseInt(locationId),
			"summerSessionId": parseInt(summerSessionId)
		}
		checkOutData.updateData = data
		localStorage.setItem("checkOutData", JSON.stringify(checkOutData));
		this.persistSummerCart();
		
		var $this = this;
		bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForStandard`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data)
		})
			.then(function (response) { return response.json(); })
			.then(function (responseText) {
				ach_payment.innerHTML = "Checkout"
				ach_payment.disabled = false;
				ach_payment.pointerEvents = "auto";
				card_payment.innerHTML = "Checkout"
				card_payment.disabled = false;
				card_payment.pointerEvents = "auto";
				paylater_payment.innerHTML = "Checkout"
				paylater_payment.disabled = false;
				paylater_payment.pointerEvents = "auto";

			});
	}

	// Starts the credit GET early so the pay click does not wait on a cold Lambda.
	prefetchCreditBalance() {
		var memberId = this.memberData && this.memberData.memberId;
		if (!memberId || typeof Utils === "undefined" || typeof Utils.sharedJsonGet !== "function") {
			return;
		}
		if (!window.BDC_API || !window.BDC_API.referral) {
			return;
		}
		Utils.sharedJsonGet(window.BDC_API.referral + "getCreditBalance/" + memberId).catch(function () {});
	}

	// Updates click events in the database and redirects to the checkout URL
	async updateClickEventInDB(checkOutUrl, paymentType) {
		let checkOutData = localStorage.getItem('checkOutData')
    	var ach_payment = document.getElementById('ach_payment');
		var card_payment = document.getElementById('card_payment');
		var paylater_payment = document.getElementById('paylater_payment');
    	ach_payment.innerHTML = "Processing..."
    	ach_payment.style.pointerEvents = "none";
    	card_payment.innerHTML = "Processing..."
    	card_payment.style.pointerEvents = "none";
		if (paylater_payment) {
			paylater_payment.innerHTML = "Processing...";
			paylater_payment.style.pointerEvents = "none";
		}
		var restorePayButtons = function () {
			ach_payment.innerHTML = "Checkout";
			ach_payment.style.pointerEvents = "auto";
			card_payment.innerHTML = "Checkout";
			card_payment.style.pointerEvents = "auto";
			if (paylater_payment) {
				paylater_payment.innerHTML = "Checkout";
				paylater_payment.style.pointerEvents = "auto";
			}
		};
		if(checkOutData == undefined){
			restorePayButtons();
			return true
		}
		// Prod = bergendebate.com, staging = webflow.io — pick from current page
		var SITE_HOST = window.location.origin;
		var cancelUrl = new URL(SITE_HOST + window.location.pathname);
		//var cancelUrl = new URL(window.location.href);
		// Always enforce returnType for Stripe cancel-back flow
		cancelUrl.searchParams.set('returnType', 'back');

		var checkoutAmount = this.getDisplayedCheckoutAmount();
		this.setCreditModalBaseAmount(checkoutAmount);
		
		checkOutData = JSON.parse(checkOutData)
		// Match class checkout flow: ask whether to apply available credits before checkout URL generation.
		var applyCredit = false;
		if (typeof Utils !== "undefined" && typeof Utils.waitForCreditApplicationChoice === "function") {
			var creditMemberId = String((this.memberData && this.memberData.memberId) || "");
			applyCredit = await Utils.waitForCreditApplicationChoice(creditMemberId);
		}
		// achAmount / cardAmount must mirror what the UI shows. cardAmount applies the
		// (+0.30)/0.971 processing fee PER selected program (same as updatePriceForCardPayment),
		// so we can't just do (achTotal + 0.30)/0.971 when multiple items are selected.
		var checkoutAmounts = this.getRequestAmounts();
		var requestAchAmount = parseFloat(checkoutAmounts.ach || 0);
		var requestCardAmount = parseFloat(checkoutAmounts.card || 0);
		// `amount` represents the actual charge (ACH base on ach tab, card-with-fee on card tab).
		var requestAmount = (paymentType === 'card_payment') ? requestCardAmount : requestAchAmount;
		// Credit application is handled server-side; client only relays the user's choice via applyCredit flag.
		var coreLabel = String((this.$coreData && this.$coreData.label) || "").trim().toLowerCase();
		var selectedUpsellIds = this.$selectedProgram
			.filter(item => item && item.upsellProgramId != null)
			.filter(item => {
				// when core/base already represents that semester.
				if (!coreLabel) return true;
				var itemLabel = String(item.label || "").trim().toLowerCase();
				return itemLabel !== coreLabel || item.upsellProgramId === (this.$coreData && this.$coreData.upsellProgramId);
			})
			.map(item => item.upsellProgramId);
		// Drop core id so the array only carries true addons; if none selected, fall back to [coreId]
		// so backend still receives the baseline program id (matches legacy behavior).
		if (this.$coreData && this.$coreData.upsellProgramId) {
			selectedUpsellIds = selectedUpsellIds.filter(id => id !== this.$coreData.upsellProgramId);
		}
		if (selectedUpsellIds.length === 0 && this.$coreData && this.$coreData.upsellProgramId) {
			selectedUpsellIds = [this.$coreData.upsellProgramId];
		}
		var hasFee = paymentType === 'card_payment';
		var checkoutLabel = "Summer | " + this.memberData.programName;
		var latestCheckoutId = (this.$checkoutData && this.$checkoutData.checkoutId)
			? this.$checkoutData.checkoutId
			: checkOutData.checkoutData.checkoutId;
		var data = {
			"checkoutId": latestCheckoutId,
			"label": checkoutLabel,
			"memberId": this.memberData.memberId,
			"isSummerData": true,
			"upsellProgramIds": selectedUpsellIds,
			"amount": Math.round(parseFloat(requestAmount || 0) * 100),
			"achAmount": parseFloat(requestAchAmount.toFixed(2)),
			"cardAmount": parseFloat(requestCardAmount.toFixed(2)),
			"source": "cart_page",
			"has_fee": hasFee,
			"applyCredit": applyCredit,
			// Stripe success lands on this host's payment-confirmation page
			"successUrl": SITE_HOST + "/payment-confirmation?type=Summer&programName=" + this.memberData.programName,
			//"successUrl":"https://www.bergendebate.com/members/"+this.webflowMemberId,
			"cancelUrl": cancelUrl.href
		}
		// Backend requires an explicit base / upsell breakdown whenever real upsells are selected.
		if (checkoutAmounts.hasUpsells) {
			data.achBaseAmount = parseFloat(checkoutAmounts.achBaseAmount.toFixed(2));
			data.cardBaseAmount = parseFloat(checkoutAmounts.cardBaseAmount.toFixed(2));
			data.achUpsellAmount = parseFloat(checkoutAmounts.achUpsellAmount.toFixed(2));
			data.cardUpsellAmount = parseFloat(checkoutAmounts.cardUpsellAmount.toFixed(2));
		}
		
		var $this = this;
		bdcFetch(`${window.BDC_API.paymentCheckout}checkoutUrlForStandard`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data)
		})
			.then(function (response) { return response.json(); })
			.then(function (responseText) {
      const isStringSuccessResponse = typeof responseText === "string" &&
        responseText.toLowerCase().includes("updated successfully");
      if (isStringSuccessResponse) {
        // Keep Processing until Stripe opens; flipping back to Checkout looks like a stall.
        window.location = checkOutUrl;
        return;
      }
      if (responseText.success) {
        $this.$checkoutData = responseText;
        if (paymentType == 'ach_payment' && responseText.achUrl) {
          window.location = responseText.achUrl;
        } else if (paymentType == 'card_payment' && responseText.cardUrl) {
          window.location = responseText.cardUrl;
        } else if (paymentType == 'paylater_payment' && responseText.paylaterUrl) {
          window.location = responseText.paylaterUrl;
        } else {
		  restorePayButtons();
          console.error("[SummerCheckout] Missing updated redirect URL, stopping fallback to stale URL", {
            paymentType: paymentType,
            responseText: responseText
          });
          return;
        }
      }else {
		restorePayButtons();
        console.error("[SummerCheckout] checkoutUrlForStandard failed, stopping fallback to stale URL", {
          paymentType: paymentType,
          responseText: responseText
        });
        return;
      }
    }).catch(function () {
			restorePayButtons();
		});
	}
  
	
	// Shows a specific checkout tab and hides others
	activateDiv(divId) {
		// Guard against delayed async/UI callbacks that can immediately jump back to payment
		// right after restoring from Stripe/Chrome back flow.
		if (divId === 'checkout_payment' && this.$backRestoreTs && (Date.now() - this.$backRestoreTs) < 3000) {
			return;
		}
		var divIds = ['checkout_program', 'checkout_student_details', 'checkout_payment', 'pf_labs_error_message'];
		// Remove the active class from all div elements
		divIds.forEach(id => {
			// Webflow pages can accidentally render duplicate IDs across wrappers/symbols.
			// Handle all matching nodes, not only the first getElementById result.
			var els = document.querySelectorAll('#' + id);
			els.forEach(el => {
				el.classList.remove('active_checkout_tab');
				// Hide non-active sections and clear inline display on active one.
				el.style.display = (id === divId) ? "" : "none";
			});
		});
		// Add the active class to the div with the specified id
		var activeEls = document.querySelectorAll('#' + divId);
		activeEls.forEach(el => {
			el.classList.add('active_checkout_tab');
			el.style.display = "";
		});
	}
	// Sets up event listeners for "Next" and "Previous" buttons in the checkout flow
	addEventForPrevNaxt() {
		var next_page_1 = document.getElementById('next_page_1');
		var next_page_2 = document.getElementById('next_page_2');
		var prev_page_1 = document.getElementById('prev_page_1');
		var prev_page_2 = document.getElementById('prev_page_2');
		var $this = this;
		var form = $("#checkout-form");
		next_page_1.addEventListener('click', async function () {
			var studentEmail = document.getElementById('Student-Email');
			if (studentEmail) {
				validateEmailInput(studentEmail);
				if (!studentEmail.checkValidity()) {
					studentEmail.reportValidity();
					return;
				}
			}

			if (form.valid()) {
				$this.storeBasicData();
				// Catalog price has to be in before checkoutUrlForSummer.
				if ($this._summerCatalogReady) {
					try {
						await $this._summerCatalogReady;
					} catch (e) {
						return;
					}
				}
				var eligible = true;
				if ($this.memberData.programId == '101') {
					next_page_1.innerHTML = 'Processing'
					const validate = await $this.validateUserForProgram();
					next_page_1.innerHTML = 'Next'
					eligible = validate.eligible;
				}
				if (!eligible) {
					$this.activateDiv('pf_labs_error_message');
					return;
				}
				// Block advancing to the next section until checkoutUrlForSummer
				// actually resolves; on failure (e.g. STUDENT_EMAIL_IS_PARENT) the
				// warning banner is shown and the user stays on this step.
				next_page_1.innerHTML = 'Processing...'
				next_page_1.style.pointerEvents = 'none';
				const stripeInitSuccess = await $this.initializeStripePayment();
				next_page_1.innerHTML = 'Next'
				next_page_1.style.pointerEvents = 'auto';
				if (stripeInitSuccess) {
					$this.activateDiv('checkout_student_details');
					$this.activeBreadCrumb('select-class')
				}
			}
		})
		next_page_2.addEventListener('click', function () {
			var summerSessionId = document.querySelector('input[name = checkbox]:checked');
			var locationId = document.querySelector('input[name = radio]:checked');
			var locationSessionError = document.getElementById('locationSessionError');
			if (summerSessionId && locationId) {
				locationSessionError.style.display = 'none';
				$this.activeBreadCrumb('pay-deposite')
				$this.activateDiv('checkout_payment');
				$this.showSemesterBundleModal()
				$this.prefetchCreditBalance();
				$this.updateStudentDataInDB();
			} else {
				locationSessionError.style.display = 'block';
			}


		})
		prev_page_1.addEventListener('click', function () {
			$this.activateDiv('checkout_program');
			$this.activeBreadCrumb('student-details')
		})
		pflabs_prev_page_1.addEventListener('click', function () {
			$this.activateDiv('checkout_program');
			$this.activeBreadCrumb('student-details')
		})
		prev_page_2.addEventListener('click', function () {
			// click on back button reinitialze payment tab
			document.getElementsByClassName("bank-transfer-tab")[0].click();
			//document.getElementById('w-tabs-1-data-w-tab-0').click()
			setTimeout(function () {
				$(".w-tab-link").removeClass("w--current");
				$(".w-tab-pane").removeClass("w--tab-active");
				Webflow.require('tabs').redraw();
			}, 2000);

			$this.activateDiv('checkout_student_details');
			$this.activeBreadCrumb('select-class')
		})

		//Coupon code variable (only present on some checkout pages, e.g. summer bundle)
		var coupon_code_button = document.getElementById('coupon_code_button');
		var coupon_2f_code = document.getElementById('coupon_2f_code');
		var code2fErrorMsg = document.getElementById('code-2f-error-msg');
		//Added event for validate 2F coupon code
		if (coupon_code_button && coupon_2f_code && code2fErrorMsg) {
			coupon_code_button.addEventListener('click', async function(event){
				event.preventDefault();
				if(coupon_2f_code.value == ''){
					code2fErrorMsg.style.display = 'block';
					code2fErrorMsg.innerHTML = 'Please insert coupon code';
				}else if(coupon_2f_code.value != 'TVUM89NX4P'){
					code2fErrorMsg.style.display = 'block';
					code2fErrorMsg.innerHTML = 'The code you entered is invalid. Please enter a different code.';
				}else{
					code2fErrorMsg.style.display = 'none';
					// Override accepted: create the student + checkout via the same path the
					// eligible next_page_1 flow uses. Without initializeStripePayment() the code
					// only switched tabs, so no student/checkout was created and payment silently
					// failed downstream ($checkoutData/checkOutData stayed empty).
					var originalLabel = coupon_code_button.innerHTML;
					coupon_code_button.innerHTML = 'Processing...';
					coupon_code_button.style.pointerEvents = 'none';
					// Same catalog-price wait as Next, in case the coupon is used first.
					if ($this._summerCatalogReady) {
						try {
							await $this._summerCatalogReady;
						} catch (e) {
							coupon_code_button.innerHTML = originalLabel;
							coupon_code_button.style.pointerEvents = 'auto';
							return;
						}
					}
					var stripeInitSuccess = await $this.initializeStripePayment();
					coupon_code_button.innerHTML = originalLabel;
					coupon_code_button.style.pointerEvents = 'auto';
					if (stripeInitSuccess) {
						$this.activateDiv('checkout_student_details');
						$this.activeBreadCrumb('select-class')
					}
				}
			})
		}
	}
	// Stores basic student form data in local storage
	storeBasicData() {
		var studentFirstName = document.getElementById('Student-First-Name');
		var studentLastName = document.getElementById('Student-Last-Name');
		var studentEmail = document.getElementById('Student-Email');
		var studentGrade = document.getElementById('Student-Grade');
		var studentSchool = document.getElementById('Student-School');
		var studentGender = document.getElementById('Student-Gender');
		var studentName = document.getElementById('studentName');
		//save data in local storage
		var data = {
			"studentEmail": studentEmail.value,
			"firstName": studentFirstName.value,
			"lastName": studentLastName.value,
			"grade": studentGrade.value,
			"school": studentSchool.value,
			"gender": studentGender.value,
			"prevStudent": this._resolvePrevStudentValue(),
		}
		if (studentName) {
			studentName.innerHTML = studentFirstName.value + ' ' + studentLastName.value;
		}
		localStorage.setItem("checkOutBasicData", JSON.stringify(data));
	}
	// Retrieves and updates basic student form data from local storage
	updateBasicData(old_student = false) {
		var checkoutJson = localStorage.getItem("checkOutBasicData");
		if (checkoutJson != undefined) {
			var paymentData = JSON.parse(checkoutJson);
			var studentFirstName = document.getElementById('Student-First-Name');
			var studentLastName = document.getElementById('Student-Last-Name');
			var studentEmail = document.getElementById('Student-Email');
			var studentGrade = document.getElementById('Student-Grade');
			var studentSchool = document.getElementById('Student-School');
			var studentGender = document.getElementById('Student-Gender');
			var prevStudent = document.getElementById('prevStudent-2');

			studentEmail.value = paymentData.studentEmail;

			studentFirstName.value = paymentData.firstName;

			studentLastName.value = paymentData.lastName;

			// Match the grade against select options case/space-insensitively so
			// API values like "9th Grade" still select the "9th grade" option
			if (paymentData.grade) {
				var wantGrade = String(paymentData.grade).trim().toLowerCase();
				var matchedGrade = Array.prototype.find.call(
					studentGrade.options,
					function (opt) { return opt.value.trim().toLowerCase() === wantGrade; }
				);
				if (matchedGrade) {
					studentGrade.value = matchedGrade.value;
				}
			}

			if (paymentData.school) {
				studentSchool.value = paymentData.school;
			}

			if (paymentData.gender) {
				studentGender.value = paymentData.gender;
			}
			// Saved-profile selection always counts as a returning student
			if (old_student) {
				prevStudent.value = "Yes";
				this._editingExistingStudent = true;
			} else if (paymentData.prevStudent) {
				prevStudent.value = paymentData.prevStudent;
			}
			// Restored first-time checkout still has prevStudent=No after that student was created.
			this._resolvePrevStudentValue();
		}
	}
	// Handles click events for different payment options (ACH, card, pay later)
	handlePaymentEvent() {
		var ach_payment = document.getElementById('ach_payment');
		var card_payment = document.getElementById('card_payment');
		var paylater_payment = document.getElementById('paylater_payment');
		// Browser back button event hidden fields
		var ibackbutton = document.getElementById("backbuttonstate");
		var $this = this;
		ach_payment.addEventListener('click', async function (event) {
			if (event) event.preventDefault();
			// ach_payment.innerHTML = "Processing..."
			// $this.initializeStripePayment('us_bank_account', ach_payment);
			ibackbutton.value = "1";
			await $this.updateClickEventInDB($this.$checkoutData.achUrl, 'ach_payment');
			//window.location.href = $this.$checkoutData.achUrl;
		})
		card_payment.addEventListener('click', async function (event) {
			if (event) event.preventDefault();
			// card_payment.innerHTML = "Processing..."
			// $this.initializeStripePayment('card', card_payment);
			ibackbutton.value = "1";
			await $this.updateClickEventInDB($this.$checkoutData.cardUrl, 'card_payment');
			//window.location.href = $this.$checkoutData.cardUrl;
		})
		paylater_payment.addEventListener('click', async function (event) {
			if (event) event.preventDefault();
			// paylater_payment.innerHTML = "Processing..."
			// $this.initializeStripePayment('paylater', paylater_payment);
			ibackbutton.value = "1";
			await $this.updateClickEventInDB($this.$checkoutData.payLaterUrl, 'paylater_payment');
			//window.location.href = $this.$checkoutData.payLaterUrl;
		})
	}

	// Wipe addon slices from checkOutData so a Chrome back from Stripe
	// returns the cart to the bare summer-session price; student form fields
	// and other restore data stay intact.
	_clearAddonAndBriefSelectionsFromStorage() {
		try {
			var raw = localStorage.getItem('checkOutData');
			if (!raw) return;
			var data = JSON.parse(raw);
			if (!data || typeof data !== 'object') return;
			delete data.upsellProgramIds;
			delete data.suppPro;
			delete data.selectedProgram;
			delete data.selectedBriefs;
			localStorage.setItem('checkOutData', JSON.stringify(data));
			this.persistSummerCart();
		} catch (e) {
			console.warn('Failed to clear addon/brief selections from checkOutData:', e);
		}
	}

	// Full reset of addon selections on back-from-Stripe. Handles the BFCache
	// case where $selectedProgram and addon checkboxes stay populated in
	// memory + DOM, causing stale items to reappear in the cart sidebar on the
	// next interaction. Mirrors a fresh page load: bare session price, no
	// addons ticked.
	_resetUpsellAndBriefSelections() {
		try {
			this._upsellInteracted = false;

			document.querySelectorAll('[programDetailId]').forEach(function (checkbox) {
				checkbox.checked = false;
				var cardEl = checkbox.closest(
					'.bundle-sem-content-flex-container, .banner-price-info-card'
				);
				if (cardEl) {
					cardEl.classList.remove('border-brown-red');
				}
			});

			var suppProIdE = document.getElementById('suppProIds');
			if (suppProIdE) {
				suppProIdE.value = '[]';
			}

			if (typeof this.displaySelectedSuppProgram === 'function') {
				this.displaySelectedSuppProgram([]);
			}

			// Repaint deposit / total from core baseline (BFCache can leave card-fee totals).
			this._refreshDefaultDepositDisplay();

			// Restore Add to Cart / Remove labels and clickability on banner CTAs.
			this._resetUpsellButtonUI();

			this._clearAddonAndBriefSelectionsFromStorage();
		} catch (e) {
			console.warn('Failed to reset upsell selections:', e);
		}
	}

	// Count supplementary programs selected (excludes summer core row).
	_getSelectedUpsellCount() {
		var coreId = this.$coreData && this.$coreData.upsellProgramId;
		return (Array.isArray(this.$selectedProgram) ? this.$selectedProgram : []).filter(function (program) {
			return program && program.upsellProgramId != null && program.upsellProgramId !== coreId;
		}).length;
	}

	// Reset Add to Cart / Remove button state after Chrome back from Stripe.
	_resetUpsellButtonUI() {
		var buyNowButtons = document.querySelectorAll(
			'.add-to-cart, .bundle-add-to-cart, .Button-wine-red, .button-wine-red'
		);
		buyNowButtons.forEach(function (button) {
			button.style.pointerEvents = 'auto';
			button.disabled = false;
			button.classList.remove('gray');
		});
		if (typeof this.disableEnableBuyNowButton === 'function') {
			this.disableEnableBuyNowButton();
		}
	}

	// Base summer core deposit before any upsell or card-fee adjustments.
	_getBaseCoreDepositAmount() {
		// Catalog from Mongo wins over Webflow / stale $coreData.
		if (this._catalogAchDollars > 0) {
			return this._catalogAchDollars;
		}
		var base = 0;
		if (this.$coreData) {
			if (this.$coreData._baseAmount != null) {
				base = parseFloat(this.$coreData._baseAmount);
			} else {
				base = parseFloat(String(this.$coreData.amount || 0).replace(/,/g, ''));
			}
		}
		if (isNaN(base) || base <= 0) {
			var coreProductPrice = document.getElementById('core_product_price');
			if (coreProductPrice && coreProductPrice.value) {
				base = parseFloat(String(coreProductPrice.value).replace(/,/g, '')) || 0;
			}
		}
		if ((isNaN(base) || base <= 0) && this.memberData && this.memberData.achAmount) {
			base = parseFloat(String(this.memberData.achAmount).replace(/,/g, '')) || 0;
		}
		return isNaN(base) ? 0 : base;
	}

	// Mongo achPrice/cardPrice are cents; cart UI and checkout payload use dollars.
	_catalogCentsToDollars(cents) {
		var n = parseInt(cents, 10);
		if (isNaN(n) || n <= 0) return null;
		return n / 100;
	}

	// Keep two decimals so CMS 1800.00 becomes 1900.00, not 1900.
	_formatCatalogDisplayAmount(dollars) {
		return this.numberWithCommas(dollars.toFixed(2));
	}

	// Card toggle must show Mongo cardPrice ($1,379.51), not (ACH+0.30)/0.971 ($1,385.48).
	_cardDollarsFromAchTotal(achTotal, programCount) {
		var ach = parseFloat(achTotal) || 0;
		var count = programCount || 1;
		if (ach <= 0) return 0;
		if (this._catalogCardDollars > 0 && this._catalogAchDollars > 0) {
			var extraAch = ach - this._catalogAchDollars;
			if (extraAch <= 0.005) {
				return this._catalogCardDollars;
			}
			var extraCount = Math.max(count - 1, 1);
			return this._catalogCardDollars + (extraAch + extraCount * 0.3) / 0.971;
		}
		return (ach + count * 0.3) / 0.971;
	}

	// Keep $coreData / selected core row on the catalog ACH amount.
	_syncCoreDataFromCatalog() {
		var ach = this._catalogAchDollars;
		if (!(ach > 0) || !this.$coreData) return;
		var bundleDiscount = parseFloat(this.$coreData._bundleDiscount || 0) || 0;
		if (isNaN(bundleDiscount)) bundleDiscount = 0;
		this.$coreData._baseAmount = ach;
		this.$coreData.amount = ach;
		this.$coreData.disc_amount = this.numberWithCommas(ach.toFixed(2));
		this.$coreData._bundleDiscountedAmount = (ach - bundleDiscount).toFixed(2);
		var coreId = this.$coreData.upsellProgramId;
		if (Array.isArray(this.$selectedProgram)) {
			this.$selectedProgram.forEach(function (program) {
				if (program && program.upsellProgramId === coreId) {
					program._baseAmount = ach;
					program.amount = ach;
					program.disc_amount = this.$coreData.disc_amount;
					program._bundleDiscountedAmount = this.$coreData._bundleDiscountedAmount;
				}
			}, this);
		}
	}

	// Paint memberData + core price DOM from ACH/card dollar amounts.
	_applyDisplayedCatalogAmounts(achDollars, cardDollars) {
		if (!(achDollars > 0)) return;
		this.memberData.achAmount = String(achDollars);
		if (cardDollars > 0) this.memberData.cardAmount = String(cardDollars);

		var formatted = this._formatCatalogDisplayAmount(achDollars);
		var money = "$" + formatted;
		var coreInput = document.getElementById("core_product_price");
		if (coreInput) coreInput.value = formatted;

		document.querySelectorAll("[data-stripe='totalDepositPrice']").forEach(function (el) {
			el.innerHTML = money;
			el.setAttribute("data-stripe-price", formatted);
		});
		// Webflow duplicates #mobile_price_details without data-stripe — keep those in sync too.
		document.querySelectorAll("#mobile_price_details, .price-order-details").forEach(function (el) {
			el.innerHTML = money;
			if (el.hasAttribute("data-stripe-price")) {
				el.setAttribute("data-stripe-price", formatted);
			}
		});
		var grayElem = document.querySelector(".current-price-gray");
		if (grayElem) grayElem.innerHTML = money;

		var totalAmountInput = document.getElementById("totalAmount");
		if (totalAmountInput) totalAmountInput.value = String(achDollars);

		this._catalogAchDollars = achDollars;
		if (cardDollars > 0) this._catalogCardDollars = cardDollars;
		this._syncCoreDataFromCatalog();
	}

	// Paint the program's single ACH/card price. Session choice does not change it.
	applySummerCatalogPrices(apiData) {
		var achDollars = this._catalogCentsToDollars(apiData && apiData.achPrice);
		if (achDollars == null) return;
		var cardDollars = this._catalogCentsToDollars(apiData && apiData.cardPrice);
		this._applyDisplayedCatalogAmounts(achDollars, cardDollars);
	}

	// Reset Deposit (Due Now) and payment totals after Chrome back from Stripe.
	_refreshDefaultDepositDisplay() {
		var baseDeposit = this._getBaseCoreDepositAmount();

		// Core only in memory; revert bundle discount if addons are cleared.
		if (this.$coreData) {
			if (this.$coreData._baseAmount != null) {
				this.$coreData.amount = this.$coreData._baseAmount;
			}
			this.$selectedProgram = [this.$coreData];
		} else {
			this.$selectedProgram = [];
		}

		if (typeof this.applyInitialBundleTotals === 'function') {
			this.applyInitialBundleTotals(baseDeposit);
		}

		var formatted = this.numberWithCommas(baseDeposit.toFixed(2));
		document.querySelectorAll("[data-stripe='totalDepositPrice']").forEach(function (el) {
			el.innerHTML = '$' + formatted;
			el.setAttribute('data-stripe-price', formatted);
		});

		document.querySelectorAll("[data-stripe='addon-deposit-price']").forEach(function (el) {
			el.innerHTML = '$' + formatted;
		});

		var grayElem = document.querySelector('.current-price-gray');
		if (grayElem) {
			grayElem.innerHTML = '$' + formatted;
		}

		if (typeof this.applyTotalsForTab === 'function') {
			this.applyTotalsForTab(this.getCurrentPaymentTab(), true);
		}

		if (typeof this.renderAddonRowPrices === 'function') {
			this.renderAddonRowPrices(this.getCurrentPaymentTab());
		}
		if (typeof this.syncBannerPrices === 'function') {
			this.syncBannerPrices();
		}

		if (typeof Utils !== 'undefined' && Utils.calculateDiscountPrice) {
			Utils.calculateDiscountPrice();
		}
	}

	// Handles browser and Stripe back button functionality to restore checkout state
	setUpBackButtonTab() {
		var query = window.location.search;
		var urlPar = new URLSearchParams(query);
		var returnType = urlPar.get('returnType');
		// Get local storage data for back button
		var checkoutJson = localStorage.getItem("checkOutData");
		// Browser back button event hidden fields
		var ibackbutton = document.getElementById("backbuttonstate");
		if ((returnType == 'back' || ibackbutton.value == 1) && checkoutJson != undefined) {
			var paymentData = JSON.parse(checkoutJson);
			//console.log('checkoutData', paymentData)

			var studentFirstName = document.getElementById('Student-First-Name');
			var studentLastName = document.getElementById('Student-Last-Name');
			var studentEmail = document.getElementById('Student-Email');
			var studentGrade = document.getElementById('Student-Grade');
			var studentSchool = document.getElementById('Student-School');
			var studentGender = document.getElementById('Student-Gender');
			var prevStudent = document.getElementById('prevStudent-2');
			var fort_lee_location = document.getElementById('fort_lee_location');
			var glen_rock_location = document.getElementById('glen_rock_location');
			var livingston_location = document.getElementById('livingston_location');
			var white_plains_location = document.getElementById('white_plains_location');
			// Update all local storage data
			studentEmail.value = paymentData.studentEmail;

			studentFirstName.value = paymentData.firstName;

			studentLastName.value = paymentData.lastName;

			// Match the grade against select options case/space-insensitively so
			// API values like "9th Grade" still select the "9th grade" option
			if (paymentData.grade) {
				var wantGrade = String(paymentData.grade).trim().toLowerCase();
				var matchedGrade = Array.prototype.find.call(
					studentGrade.options,
					function (opt) { return opt.value.trim().toLowerCase() === wantGrade; }
				);
				if (matchedGrade) {
					studentGrade.value = matchedGrade.value;
				}
			}

			if (paymentData.school) {
				studentSchool.value = paymentData.school;
			}

			if (paymentData.gender) {
				studentGender.value = paymentData.gender;
			}
			if (paymentData.prevStudent) {
				prevStudent.value = paymentData.prevStudent;
			}
			// Back from Stripe can restore a family student with prevStudent=No.
			this._resolvePrevStudentValue();
			// Guard against partial local storage where user never completed session/location step.
			var restoredUpdateData = paymentData.updateData || {};
			if (restoredUpdateData.locationId == 1) {
				fort_lee_location.checked = true;
			} else if(restoredUpdateData.locationId == 4){
				livingston_location.checked = true;
			} else if(restoredUpdateData.locationId == 6){
				white_plains_location.checked = true;
			} else if(restoredUpdateData.locationId) {
				glen_rock_location.checked = true;
			}
			this.syncLocationContainerSelection();
			if(restoredUpdateData.locationId){
				document.querySelector('.cart-location-container').style.display = "block";
			}
			const sessionEls = document.querySelectorAll('input[data-name="Checkbox"]');
			sessionEls.forEach(el=>{
				if(restoredUpdateData.summerSessionId && el.value == restoredUpdateData.summerSessionId){
					el.checked = true;
					var sessionCard = el.closest('.core-session-container.core-product-container');
					if (sessionCard) {
						document.querySelectorAll('.core-session-container.core-product-container').forEach(function (card) {
							card.classList.remove('core-product-selected');
						});
						sessionCard.classList.add('core-product-selected');
					}
				}
			})

			if (paymentData.checkoutData) {
				this.$checkoutData = paymentData.checkoutData;
				this.$backRestoreTs = Date.now();
				this.resetPaymentTabUI();
				this.activateDiv('checkout_program');
				this.activeBreadCrumb('student-details');
				// Ensure class-selection submit stays clickable after back restore/BFCache.
				this.resetClassSelectionSubmitButton();
				this.resetPaymentCheckoutButtons();
				// Some delayed scripts can switch to the next step; enforce the expected step once more.
				var $this = this;
				setTimeout(function () {
					$this.resetPaymentTabUI();
					$this.activateDiv('checkout_program');
					$this.activeBreadCrumb('student-details');
					$this.resetClassSelectionSubmitButton();
					$this.resetPaymentCheckoutButtons();
				}, 1200);
			}
			// Reset addons on Chrome back from Stripe so user re-picks them fresh.
			// Covers BFCache where memory + DOM checkbox state survive; localStorage
			// alone wasn't enough since updateAmount reads $selectedProgram in memory.
			this._resetUpsellAndBriefSelections();
			// Consume back markers so a new checkout attempt generates fresh flow/URLs.
			if (ibackbutton) {
				ibackbutton.value = "0";
			}
		} else {
			// removed local storage when checkout page rendar direct without back button
			localStorage.removeItem("checkOutData");
		}
	}
	resetClassSelectionSubmitButton() {
		// Use querySelectorAll in case multiple wrappers/symbol instances exist.
		var nextButtons = document.querySelectorAll('#next_page_2');
		nextButtons.forEach(function (btn) {
			btn.innerHTML = "Next";
			btn.style.pointerEvents = "auto";
			btn.disabled = false;
		});
	}
	resetPaymentCheckoutButtons() {
		var ach_payment = document.getElementById('ach_payment');
		var card_payment = document.getElementById('card_payment');
		var paylater_payment = document.getElementById('paylater_payment');
		[ach_payment, card_payment, paylater_payment].forEach(function (btn) {
			if (!btn) return;
			btn.style.pointerEvents = "auto";
			btn.disabled = false;
		});
		if (ach_payment) ach_payment.innerHTML = "Checkout";
		if (card_payment) card_payment.innerHTML = "Checkout";
		if (paylater_payment) paylater_payment.innerHTML = "Checkout";
	}
	resetPaymentTabUI() {
		// Clear cached Webflow tab selection so checkout button is not pre-shown on browser back.
		var tabLinks = document.querySelectorAll('.checkout-payment-cards .w-tab-link');
		tabLinks.forEach(function (tab) {
			tab.classList.remove('w--current');
			tab.setAttribute('aria-selected', 'false');
			var paneId = tab.getAttribute('aria-controls');
			if (!paneId) {
				var href = tab.getAttribute('href') || "";
				if (href.indexOf("#") === 0) {
					paneId = href.substring(1);
				}
			}
			if (paneId) {
				var pane = document.getElementById(paneId);
				if (pane) {
					pane.classList.remove('w--tab-active');
				}
			}
		});
		if (typeof Webflow !== "undefined" && Webflow.require) {
			try {
				Webflow.require('tabs').redraw();
			} catch (e) {}
		}
	}
	// Chrome-only browser back support without changing Stripe return flow
	attachChromeBackRefreshHandler() {
		var $this = this;
	  
		window.addEventListener('pageshow', function (event) {
		  const urlPar = new URLSearchParams(window.location.search);
		  let returnType = urlPar.get('returnType');
		  const ibackbutton = document.getElementById("backbuttonstate");
		  const hasBrowserBackMarker = !!(ibackbutton && ibackbutton.value == 1);
	  
		  const navEntries = performance.getEntriesByType("navigation");
		  const isHistoryNav =
			navEntries &&
			navEntries.length > 0 &&
			navEntries[0].type === "back_forward";
		  // If Chrome/browser back restored from BFCache and marker exists, re-attach returnType
		  // so downstream flow is consistent with Stripe cancel return behavior.
		  if (!returnType && hasBrowserBackMarker && (event.persisted || isHistoryNav) && window.history && window.history.replaceState) {
			urlPar.set('returnType', 'back');
			var newQuery = urlPar.toString();
			var newUrl = window.location.pathname + (newQuery ? ("?" + newQuery) : "") + window.location.hash;
			window.history.replaceState({}, "", newUrl);
			returnType = 'back';
		  }
		  // Restore on Stripe return, or on browser history restore when marker is present.
		  if (returnType === 'back' || ((event.persisted || isHistoryNav) && hasBrowserBackMarker)) {
			setTimeout(function () {
				$this.setUpBackButtonTab();
				$this.resetClassSelectionSubmitButton();
				$this.resetPaymentCheckoutButtons();
			}, 200);
		  }
		});
	  }
	// Orchestrates the rendering of summer session data and initializes event handlers
	async renderPortalData(memberId) {
		try {
			// Handle checkout button
			this.handlePaymentEvent();
			this.prefetchCreditBalance();
			// Handle previous and next button
			this.addEventForPrevNaxt();
			// activate program tab
			this.activateDiv('checkout_program')
			// loader icon code
			var spinner = document.getElementById('half-circle-spinner');
			spinner.style.display = 'block';
			// Signed-in parents land on Student Details, so paint that list first.
			this.loadCheckoutStudentProfiles().catch(function () {});
			this.updateBasicData();
			var $this = this;
			var studentReady = (async function () {
				// Dropdown and Choose Student cards share one getCheckoutStudentProfiles call.
				$this.updateOldStudentList();
				await $this.renderCheckoutStudentProfileCards();
				$this._bindCreateStudentContainerClick();
				// Hide the overlay once the student picker is on screen.
				if (spinner) spinner.style.display = 'none';
			})();
			// Sessions and catalog price stay required before Next can start checkout.
			this._summerCatalogReady = (async function () {
				const data = await $this.fetchData('getSummerSessionDetails/' + $this.memberData.memberId + '/' + $this.memberData.programId);
				// Paint Mongo catalog over the Webflow CMS $1,800 (or whatever is baked in).
				$this.applySummerCatalogPrices(data);
				// Display summer session
				$this.displaySessionsData(data);
				$this.setupLocationContainerSelection();
				// Setup back button for browser and stripe checkout page
				$this.resetClassSelectionSubmitButton();
				$this.resetPaymentCheckoutButtons();
				$this.setUpBackButtonTab();
				$this.attachChromeBackRefreshHandler();
			})();
			await this._summerCatalogReady;
			await studentReady;
		} catch (error) {
			console.error('Error rendering random number:', error);
		}
	}
	// Highlights the active step in the breadcrumb navigation
	activeBreadCrumb(activeId) {
		let breadCrumbList = document.querySelectorAll(" ul.c-stepper li");
		breadCrumbList.forEach((element) => element.classList.remove("active"));
		document.getElementById(activeId).classList.add("active");
	}


	// Handles adding supplementary programs to the cart (delegated; see _bindAddToCartDelegated)
	addToCart() {
      // Binding is in constructor via _bindAddToCartDelegated so it runs after dynamic banner render.
    }

	// Clicks the primary cart CTA (e.g. .Button-wine-red): same price refresh as the checkbox flow,
	// but does not auto-check every future-session upsell in the banner.
	_bindAddToCartDelegated() {
      if (this._addToCartDelegatedBound) {
        return;
      }
      this._addToCartDelegatedBound = true;
      const $this = this;
      const addToCartSelector = ".add-to-cart, .bundle-add-to-cart, .Button-wine-red, .button-wine-red";
      console.log("[SummerCheckout][AddToCart] delegated bind ready", {
        selector: addToCartSelector
      });
      document.addEventListener("click", (event) => {
        const btn = event.target.closest(
          addToCartSelector
        );
        if (!btn) {
          return;
        }
        const isWineRedButton = btn.classList.contains("Button-wine-red") || btn.classList.contains("button-wine-red");
        console.log("[SummerCheckout][AddToCart] click captured", {
          isWineRedButton: isWineRedButton,
          text: (btn.textContent || "").trim(),
          classes: btn.className
        });
        if (isWineRedButton) {
          console.log("[SummerCheckout][Button-wine-red] click detected", {
            text: (btn.textContent || "").trim(),
            classes: btn.className
          });
        }
        const apiUpsellPrograms = $this._getBannerAutoUpsellPrograms();
        console.log("🚀 ~ CheckOutWebflow ~ _bindAddToCartDelegated ~ apiUpsellPrograms:", apiUpsellPrograms)
        if (apiUpsellPrograms.length === 0) {
          if (isWineRedButton) {
            console.log("[SummerCheckout][Button-wine-red] no upsell programs from API");
          }
          return;
        }

        const coreId = $this.$coreData && $this.$coreData.upsellProgramId;
        const selectedById = new Set(
          (Array.isArray($this.$selectedProgram) ? $this.$selectedProgram : [])
            .map((program) => program && program.upsellProgramId)
            .filter((id) => id != null)
        );

        if (isWineRedButton) {
          const bannerProgramIds = apiUpsellPrograms
            .map((p) => p && p.upsellProgramId)
            .filter((id) => id != null && id !== coreId);
          const allBannerUpsellsSelected =
            bannerProgramIds.length > 0 &&
            bannerProgramIds.every((id) => selectedById.has(id));
          if (allBannerUpsellsSelected) {
            event.preventDefault();
            bannerProgramIds.forEach((id) => {
              $this.removeSuppProgram(id);
            });
            const semesterBundleModalRm = document.getElementById("semester-bundle-modal");
            $this.closeModal(semesterBundleModalRm);
            window.scrollTo({ top: 0, behavior: "smooth" });
            $this.disableEnableBuyNowButton();
            return;
          }
        }

        event.preventDefault();

        $this._upsellInteracted = true;

        // existing `change` flow; if not, add directly into selected state.
        var autoCheckedCount = 0;
        apiUpsellPrograms.forEach((program) => {
          const programId = program.upsellProgramId;
          if (programId == null || programId === coreId) {
            return;
          }
          const matchingCheckboxes = document.querySelectorAll(
            '.bundleProgram[programDetailId="' + programId + '"]'
          );
          if (matchingCheckboxes.length > 0) {
            matchingCheckboxes.forEach((checkbox) => {
              if (!checkbox.checked) {
                checkbox.checked = true;
                checkbox.dispatchEvent(new Event("change", { bubbles: true }));
                autoCheckedCount += 1;
              }
            });
            return;
          }
          if (!selectedById.has(programId)) {
            $this.$selectedProgram.push(program);
            selectedById.add(programId);
            if (!$this.$suppPro.some(function (p) { return p && p.upsellProgramId === programId; })) {
              $this.$suppPro.push(program);
            }
          }
        });
        if (isWineRedButton) {
          console.log("[SummerCheckout][Button-wine-red] selection sync complete", {
            apiUpsellPrograms: apiUpsellPrograms.length,
            autoCheckedCount: autoCheckedCount,
            selectedProgramCount: Array.isArray($this.$selectedProgram) ? $this.$selectedProgram.length : 0
          });
        }

        // Hard de-dupe by upsellProgramId to avoid duplicate totals.
        $this.$selectedProgram = $this.$selectedProgram.filter((program, index, arr) => {
          return index === arr.findIndex((item) => item && item.upsellProgramId === program.upsellProgramId);
        });

        if ($this.$coreData && $this.$coreData._baseAmount != null) {
          const hasAnyUpsell = $this.$selectedProgram.some((program) => {
            return program && program.upsellProgramId !== coreId;
          });
          $this.$coreData.amount = hasAnyUpsell
            ? $this.$coreData._bundleDiscountedAmount
            : $this.$coreData._baseAmount;
        }
        $this.updateAmount(0);
        if (isWineRedButton) {
          console.log("[SummerCheckout][Button-wine-red] updateAmount executed", {
            selectedProgramCount: Array.isArray($this.$selectedProgram) ? $this.$selectedProgram.length : 0
          });
        }

        const semesterBundleModal = document.getElementById("semester-bundle-modal");
        $this.closeModal(semesterBundleModal);
        window.scrollTo({ top: 0, behavior: "smooth" });
        $this.disableEnableBuyNowButton();
      }, true);
    }

	// Updates the total amount displayed in the cart
	updateAmount(amount){
      var totalAmountInput = document.getElementById("totalAmount");
      var totalPriceAllText = document.querySelectorAll(
        "[data-stripe='totalDepositPrice']"
      );
      var selectedIds = [];
      var cartLineTotal = 0;
      if (this.$selectedProgram.length > 0) {
        cartLineTotal = parseFloat(
          this.$selectedProgram
            .reduce((total, program) => total + (parseFloat((program.amount + "").replace(/,/g, "")) || 0), 0)
            .toFixed(2)
        );
      }
      // Only rewrite the visible price elements after the user has interacted
      // with an upsell checkbox. Before that first interaction we leave the
      // Webflow CMS-rendered price alone, as requested.
      var canPaintVisible = this._upsellInteracted === true;
      totalPriceAllText.forEach(totalPriceText=>{
        var sumOfSelectedPrograms = 0;
		if(this.$selectedProgram.length > 0){
			 sumOfSelectedPrograms = (
			this.$selectedProgram.reduce((total, program) => total + (parseFloat((program.amount + "").replace(/,/g, "")) || 0), 0)
			).toFixed(2);
			if (canPaintVisible) {
				totalPriceText.innerHTML = "$" + this.numberWithCommas(sumOfSelectedPrograms);
				totalPriceText.setAttribute("data-stripe-price", this.numberWithCommas(sumOfSelectedPrograms));
			}
		}else{
			var dataStripePrice = totalPriceText.getAttribute("data-stripe-price");
      if(dataStripePrice){
        dataStripePrice = dataStripePrice.replace(/,/g, '');
      }
      dataStripePrice = parseFloat(dataStripePrice);
      if (canPaintVisible) {
        totalPriceText.innerHTML = "$" + this.numberWithCommas(dataStripePrice);
        totalPriceText.setAttribute("data-stripe-price", this.numberWithCommas(dataStripePrice));
      }
      if (totalPriceAllText.length && totalPriceText === totalPriceAllText[0]) {
        cartLineTotal = dataStripePrice;
      }
		}

		if (canPaintVisible) {
			const grayElem = document.querySelector(".current-price-gray");
			if (grayElem) {
				grayElem.innerHTML = totalPriceText.innerHTML;
			}
		}
       
        
      });
      if (totalAmountInput) {
        totalAmountInput.value = isNaN(cartLineTotal) ? "0" : String(cartLineTotal);
      }
      var suppProIdE = document.getElementById("suppProIds");
      var allSupIds = this.$selectedProgram.map(item => item.upsellProgramId);
      suppProIdE.value = JSON.stringify(allSupIds);

      // Update selected supplementary program ids
      this.displaySelectedSuppProgram(allSupIds);

      // Persist current upsell snapshot so Chrome back from Stripe can restore it
      this.updateCheckOutData({
        upsellProgramIds: allSupIds,
        suppPro: this.$suppPro,
        selectedProgram: this.$selectedProgram
      });

      // Re-render the total for the currently active payment tab so the card tab
      // reflects the new per-program fee total without waiting for a tab click.
      // Uses DOM (#totalAmount + #suppProIds) so it is correct across instances.
      this.applyTotalsForTab(this.getCurrentPaymentTab());
      this.syncBannerPrices();
    }

	_hasAnyUpsellSelected() {
      var coreId = this.$coreData && this.$coreData.upsellProgramId;
      return (this.$selectedProgram || []).some(function (p) {
        return p && p.upsellProgramId != null && p.upsellProgramId !== coreId;
      });
    }

	// Sidebar line items when bundling
	_getOrderDetailProgramsForDisplay(selectedIds) {
      if (!this._hasAnyUpsellSelected()) {
        return [];
      }
      var coreId = this.$coreData && this.$coreData.upsellProgramId;
      var programs = [];
      var coreProg = (this.$selectedProgram || []).find(function (p) {
        return p && p.upsellProgramId === coreId;
      }) || this.$coreData;
      if (coreProg) {
        programs.push(coreProg);
      }
      (Array.isArray(selectedIds) ? selectedIds : []).forEach((id) => {
        if (id == null || id === coreId) {
          return;
        }
        var prog = (this.$suppPro || []).find((p) => p && p.upsellProgramId == id)
          || (this.$selectedProgram || []).find((p) => p && p.upsellProgramId == id);
        if (prog && !programs.some((p) => p.upsellProgramId === prog.upsellProgramId)) {
          programs.push(prog);
        }
      });
      return programs;
    }

	// Displays selected supplementary programs in the sidebar
	displaySelectedSuppProgram(selectedIds) {
      var programsToShow = this._getOrderDetailProgramsForDisplay(selectedIds);
      var selectedSuppPro = document.getElementById("add-on-program-desktop");
      var selectedSuppProMob = document.getElementById("add-on-program-mobile");
  
      if (selectedSuppPro != null) {
        selectedSuppPro.innerHTML = "";
        if (programsToShow.length > 0) {
          this.displaySelectedSuppPrograms(programsToShow, selectedSuppPro);
          selectedSuppPro.style.display = "block";
        }
        else {
          selectedSuppPro.style.display = "none";
        }
      }
  
      if (selectedSuppProMob != null) {
        selectedSuppProMob.innerHTML = "";
        if (programsToShow.length > 0) {
          this.displaySelectedSuppPrograms(programsToShow, selectedSuppProMob);
          selectedSuppProMob.style.display = "block";
        }
        else {
          selectedSuppProMob.style.display = "none";
        }
      }
    }
    // Helper to render selected supplementary programs
   displaySelectedSuppPrograms(selectedData, selectedSuppPro) {
    var $this = this;
    if (!Array.isArray(selectedData)) {
      selectedData = [];
    }
    
      selectedData.forEach((sup) => {
        let mainGridWrapper = creEl("div", "cart-grid-wrapper");
      // bundle label and remove 
      let cartGridWrapper1 = creEl("div", "cart-grid-wrapper order-detail");
      let offeringType = creEl("p", "main-text bundle-semester");
      offeringType.innerHTML = sup.label;
      if(this.$coreData.upsellProgramId !== sup.upsellProgramId){
        let offeringRemove = creEl("p", "main-text brown-red-text-small");
        offeringRemove.innerHTML = "Remove";
        offeringRemove.addEventListener("click", function () {
          $this.removeSuppProgram(sup.upsellProgramId);
        });
        cartGridWrapper1.prepend(offeringType, offeringRemove);
     }else{
        cartGridWrapper1.appendChild(offeringType);
     }
     mainGridWrapper.appendChild(cartGridWrapper1)
      
      let bundlePrice = creEl("div","main-text order-details-price-no-strike");
      bundlePrice.innerHTML = "$" + $this.numberWithCommas(parseFloat(sup.amount).toFixed(2));
      bundlePrice.setAttribute("data-stripe", "addon_price");
      bundlePrice.setAttribute("addon-price",$this.numberWithCommas(parseFloat(sup.amount).toFixed(2)));
      bundlePrice.setAttribute("data-program-detail-id", String(sup.upsellProgramId));
      bundlePrice.setAttribute(
        "data-program-label",
        String(sup.label || "").trim().toLowerCase()
      );
      //cartGridWrapper3.prepend(bundleLabel);
      mainGridWrapper.appendChild(bundlePrice);
      
      // append all grid wrapper
      selectedSuppPro.appendChild(mainGridWrapper);
    });
  }
    // Removes a supplementary program from the selected list
    removeSuppProgram(suppId) {
      var suppProIdE = document.getElementById("suppProIds");
      var arrayIds = JSON.parse(suppProIdE.value);
      if (arrayIds.length > 0) {
        arrayIds.push(suppId);
        arrayIds = arrayIds.filter((i) => i != suppId);
        suppProIdE.value = JSON.stringify(arrayIds);
        this.displaySelectedSuppProgram(arrayIds);
        const checkboxEl = document.querySelectorAll(".bundleProgram");

        this.$selectedProgram = this.$selectedProgram.filter((item) => item.upsellProgramId != suppId);

        // Revert the core bundle discount if no upsell remains after this removal.
        // This mirrors the swap inside the checkbox `change` handler, which does
        // NOT fire when we programmatically toggle `checkbox.checked` below. Without
        // this, the core stays pinned to _bundleDiscountedAmount (e.g. $1,750) even
        // after the last upsell is removed via the sidebar "Remove" button.
        if (this.$coreData && this.$coreData._baseAmount != null) {
          var coreId = this.$coreData.upsellProgramId;
          var hasAnyUpsell = this.$selectedProgram.some(function (p) {
            return p && p.upsellProgramId !== coreId;
          });
          this.$coreData.amount = hasAnyUpsell
            ? this.$coreData._bundleDiscountedAmount
            : this.$coreData._baseAmount;
        }

        checkboxEl.forEach((checkbox) => {
          let programDetailId = checkbox.getAttribute("programDetailId");
          if (programDetailId == suppId) {
            checkbox.checked = !checkbox.checked;
            this.updateAmount(checkbox.value);
          }
        });
      }
	  this.disableEnableBuyNowButton();
    }
	// Fetches and displays supplementary programs
	async displaySupplementaryProgram() {
		try {
          var suppData = await this.fetchData("getUpsellProgram?session=summer", this.memberData.eTypeBaseUrl);
          const normalizedSuppData = Array.isArray(suppData) ? suppData : [];
          // Pick the first row that has upsellPrograms.
          var academicSuppData = normalizedSuppData.find((item) => {
            return item && Array.isArray(item.upsellPrograms) && item.upsellPrograms.length > 0;
          }) || normalizedSuppData[0];
          this.updateSupplementaryProgramData(
            academicSuppData && Array.isArray(academicSuppData.upsellPrograms)
              ? academicSuppData.upsellPrograms
              : []
          );
		  
		  this.createBundlePrograms(normalizedSuppData);
		  this.noThanksEvent();
        } catch (error) {
          console.error("Error fetching getUpsellProgram (summer):", error);
          this.hideUpsellModalAndData();
        }
	}	

	// Updates the internal list of supplementary program data
	updateSupplementaryProgramData(suppProData) {
      if (suppProData != null && suppProData.length > 0) {
        // this.$suppPro, Update unique supplementary program data based on upsellProgramId
        this.$suppPro.push(...suppProData);
        this.$suppPro = this.$suppPro.filter((item, index, self) =>
          index === self.findIndex((obj) => obj.upsellProgramId === item.upsellProgramId)
        );
      } else {
        // Model UN / August Intensive often have no summer upsells — hide quietly.
        this.hideUpsellModalAndData();
      }
    }

	// Mount for modal upsell list (prefers a node inside #semester-bundle-modal so the page list is not targeted by mistake)
	getModalCardContainerEl() {
      const modal = document.getElementById("semester-bundle-modal");
      return (
        (modal && modal.querySelector("[data-upSell='modal-card-container']")) ||
        document.querySelector("[data-upSell='modal-card-container']")
      );
	}

    // Hides upsell modal and containers when upsell API fails.
    hideUpsellModalAndData() {
      const semesterBundleModal = document.getElementById("semester-bundle-modal");
      this.closeModal(semesterBundleModal);
      const selectors = [
        "[data-upSell='card-container']",
        "[data-upSell='modal-card-container']",
        ".banner-price-flex-wapper",
        ".banner-price-flex-wrapper",
        ".payment-gateway-banner.summer.banner-discount",
        ".payment-gateway-banner",
      ];
      selectors.forEach((selector) => {
        document.querySelectorAll(selector).forEach((el) => {
          el.style.display = "none";
        });
      });
    }

	// Creates bundle program cards for display
	createBundlePrograms(academicData) {
      const cardContainer = document.querySelector(
        "[data-upSell='card-container']"
      );
      const modalCardContainer = this.getModalCardContainerEl();
      const hasBanner = document.querySelector(
        ".banner-price-flex-wapper, .banner-price-flex-wrapper"
      );
      // Page card container is intentionally no-render for this flow.
      if (!hasBanner && !modalCardContainer) {
        return;
      }
      if (modalCardContainer) {
        modalCardContainer.innerHTML = "";
      }
      if (cardContainer) {
        cardContainer.innerHTML = "";
      }
      // getUpsellProgram1 response may not use top-level sessionId=2.
      // Render every row that has upsellPrograms.
      academicData = (Array.isArray(academicData) ? academicData : []).filter((item) => {
        return item && Array.isArray(item.upsellPrograms) && item.upsellPrograms.length > 0;
      });
      if (academicData.length === 0) {
        this.hideUpsellModalAndData();
        return;
      }
      // If hidden due to previous empty/error response, restore visibility before rendering.
      const showSelectors = [
        "[data-upSell='card-container']",
        "[data-upSell='modal-card-container']",
        ".banner-price-flex-wapper",
        ".banner-price-flex-wrapper",
        ".payment-gateway-banner.summer.banner-discount",
        ".payment-gateway-banner",
      ];
      showSelectors.forEach((selector) => {
        document.querySelectorAll(selector).forEach((el) => {
          el.style.display = "";
        });
      });

      academicData.forEach((item) => {
        var currentSessionId = item.sessionId;
        
		var bundleData = item.upsellPrograms;

		var disc_amount = "";
		var discounted_amount = "";
		var achAmount = 0;
		var depositBase = 0;
		var bundleDiscount = parseFloat(item.disc_amount || 0);
		if (isNaN(bundleDiscount)) bundleDiscount = 0;
		var totalDepositPriceEl = document.querySelector("[data-stripe='totalDepositPrice']");
		if (totalDepositPriceEl) {
			depositBase = parseFloat(
				String(totalDepositPriceEl.getAttribute("data-stripe-price") || "0").replace(/,/g, "")
			);
			if (isNaN(depositBase) || depositBase <= 0) {
				depositBase = parseFloat(
					String(totalDepositPriceEl.textContent || "").replace(/[^0-9.]/g, "")
				) || 0;
			}
		}
		if (this.memberData.achAmount && typeof this.memberData.achAmount === "string") {
			achAmount = parseFloat(this.memberData.achAmount.replace(/,/g, ""));
		}
		// Mongo catalog wins over Webflow CMS so a DB price change shows in the cart.
		if (this._catalogAchDollars > 0) {
			depositBase = this._catalogAchDollars;
		}
		// Prefer catalog, then live Webflow deposit (e.g. half-payment $1,145).
		if (depositBase > 0) {
			disc_amount = depositBase.toFixed(2);
			discounted_amount = (depositBase - bundleDiscount).toFixed(2);
		} else if (!Number.isNaN(achAmount) && achAmount > 0) {
			disc_amount = achAmount.toFixed(2);
			discounted_amount = achAmount.toFixed(2);
			if (bundleDiscount > 0) {
				discounted_amount = (achAmount - bundleDiscount).toFixed(2);
			}
		}
		var coreData = {
			// Start at the full base amount (e.g. 1800). The bundle discount
			// (e.g. $50 off) is only applied once the user actually bundles —
			// i.e. selects at least one upsell checkbox. See the checkbox
			// change handler in createBundleCard where we swap this between
			// _baseAmount and _bundleDiscountedAmount.
			"amount": disc_amount,
			"bundle_type": "Summer",
			"desc": (item.desc ? item.desc : ""),
			"disc_amount": this.numberWithCommas(disc_amount),
      		"original_desc_amount": item.disc_amount,
			"label": "Summer",
			"sessionId": 2,
			"upsellProgramId": 99,
			"yearId": item.yearId,
			// Bundle-discount metadata (not sent to API; used internally).
			"_baseAmount": disc_amount,
			"_bundleDiscountedAmount": discounted_amount,
			"_bundleDiscount": bundleDiscount
		}
		// Paint initial totals immediately so users see price without waiting for full card render loop.
		this.applyInitialBundleTotals(coreData.amount);
        this.$coreData = coreData;
		// Upsell fetch can finish before session API; re-apply catalog onto $coreData.
		this._syncCoreDataFromCatalog();
        this.$selectedProgram = [coreData, ...this.$selectedProgram.filter(program => program.upsellProgramId !== coreData.upsellProgramId)];
        var bundlePopUpText = creEl("p", "bundle-pop-up-text");
        bundlePopUpText.innerHTML = "*To get the bundle benefits, a future session must be selected and the full tuition is due at class registration.";

        var addonHeading = creEl('p', 'bundle-sem-title-medium')
        addonHeading.innerHTML = "Add Future Session(s) "
        var addonSubHeading = creEl("span", "poppins-para bundle-sem-text");
        addonSubHeading.innerHTML = "(select at least one to bundle)";
        addonHeading.appendChild(addonSubHeading)

        if (modalCardContainer) {
          modalCardContainer.appendChild(bundlePopUpText.cloneNode(true));
          modalCardContainer.appendChild(addonHeading.cloneNode(true));
          const modalBannerRow = creEl("div", "banner-price-flex-wapper");
          modalCardContainer.appendChild(modalBannerRow);
        }

        this.renderBannerPriceLayout(Array.isArray(bundleData) ? bundleData : []);
        this.syncBannerPrices();
        this.updateAmount(0);
        this.displayTotalDiscount(item.upsellPrograms, item.disc_amount, coreData);
      });
      this.disableEnableBuyNowButton();
    }
	applyInitialBundleTotals(amount) {
		var parsed = parseFloat(String(amount || "0").replace(/,/g, ""));
		if (isNaN(parsed)) parsed = 0;
		// Only seed the hidden #totalAmount input so downstream payload /
		// request-amount helpers have the correct core baseline. The visible
		// price ([data-stripe='totalDepositPrice'], .current-price-gray) is
		// intentionally NOT touched here — we want the Webflow CMS-rendered
		// price to stay on screen until the user actually selects an upsell.
		var totalAmountInput = document.getElementById("totalAmount");
		if (totalAmountInput) {
			totalAmountInput.value = String(parsed);
		}
	}

	// Displays the total discount amount
	displayTotalDiscount(bundleData, discAmount, coreData){
      var totalDiscount = bundleData.reduce((acc, bundle) => {
          const amount = Number(bundle.portal_amount) || 0;
          const discAmount = Number(bundle.portal_disc_amount) || 0;
          return acc + (discAmount - amount);
        }, 0);
      var totalOriginalPrice = bundleData.reduce((acc, bundle) => {
          const discAmount = Number(bundle.portal_disc_amount) || 0;
          return acc + discAmount;
      }, 0);
      var coreLabel = String((coreData && coreData.label) || "").trim().toLowerCase();
      var hasCoreInBundleData = (Array.isArray(bundleData) ? bundleData : []).some((bundle) => {
        var label = String((bundle && bundle.label) || "").trim().toLowerCase();
        return coreLabel && label === coreLabel;
      });
      // Avoid double-counting core discount when API already includes current semester
      // (e.g., Summer) inside bundleData.
		if(discAmount && !hasCoreInBundleData){
			totalDiscount += parseFloat(discAmount);
		}
      var coreOriginalAmount = Number(coreData && coreData.disc_amount ? String(coreData.disc_amount).replace(/,/g, "") : 0) || 0;
      if (coreOriginalAmount > 0 && !hasCoreInBundleData) {
        totalOriginalPrice += coreOriginalAmount;
      }
		const discountEl = document.querySelectorAll('[data-addon="discount"]')
      discountEl.forEach(el=>{
        el.innerHTML = "$"+this.numberWithCommas(totalDiscount);
      })
      const discountPercentageEl = document.querySelectorAll(".bundle-sem-discount-prices");
      const discountPercent = totalOriginalPrice > 0
        ? Math.round((totalDiscount / totalOriginalPrice) * 100)
        : 0;
      discountPercentageEl.forEach((el) => {
        el.textContent = `${discountPercent}%`;
      });
    }

	// Fills static Webflow `.banner-price-flex-wapper` with API-driven layout:
	// [total] | [program 1] + [program 2] + …
	renderBannerPriceLayout(bundleData) {
      const wrappers = document.querySelectorAll(
        ".banner-price-flex-wapper, .banner-price-flex-wrapper"
      );
      if (wrappers.length === 0) {
        return;
      }
      const programs = (Array.isArray(bundleData) ? [...bundleData] : [])
        .filter((p) => p)
        .sort((a, b) => (Number(a.sessionId) || 0) - (Number(b.sessionId) || 0));
      wrappers.forEach((wrap) => {
        wrap.innerHTML = "";
      });
      if (programs.length === 0) {
        return;
      }
      const discTotal = programs.reduce((acc, p) => acc + (Number(p.disc_amount) || 0), 0);
      const amountTotal = programs.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
      const coreLabel = String((this.$coreData && this.$coreData.label) || "")
        .trim()
        .toLowerCase();
      const coreInBanner = programs.some((p) => {
        return String((p && p.label) || "").trim().toLowerCase() === coreLabel;
      });

      wrappers.forEach((wrap) => {

        const totalCard = creEl("div", "banner-price-total-info-card");
        const totalGray = creEl("div", "bundle-sem-popup-price-gray-del");
        totalGray.setAttribute("data-addon", "price");
        totalGray.setAttribute("data-api-price", String(discTotal));
        totalGray.textContent = "$" + this.numberWithCommas(discTotal);
        const totalRed = creEl("div", "bundle-sem-pop-up-total-price-text");
        totalRed.setAttribute("data-addon", "discount-price");
        totalRed.setAttribute("data-api-discount-price", String(amountTotal));
        totalRed.textContent = "$" + this.numberWithCommas(amountTotal);
        totalCard.appendChild(totalGray);
        totalCard.appendChild(totalRed);
        wrap.appendChild(totalCard);

        const divider = creEl("div", "vertical-divider");
        wrap.appendChild(divider);

        programs.forEach((p, i) => {
          const programCard = creEl("div", "banner-price-info-card");
          const programLabel = String((p && p.label) || "").trim().toLowerCase();
          programCard.setAttribute("data-program-label", programLabel);
          if (coreLabel && programLabel === coreLabel) {
            programCard.setAttribute("data-banner-core-slot", "true");
          } else if (i === 0 && !coreInBanner) {
            programCard.setAttribute("data-banner-core-slot", "true");
          }
          const input = creEl("input", "bundle-sem-checkbox bundleProgram");
          input.type = "checkbox";
          input.name = "bundle-sem";
          input.setAttribute("programDetailId", p.upsellProgramId);
          input.value = p.amount != null ? String(p.amount) : "0";
          input.style.display = "none";
          programCard.appendChild(input);

          const gray = creEl("div", "bundle-sem-popup-price-gray-del");
          gray.setAttribute("data-addon", "price");
          gray.setAttribute("data-api-price", String(p.disc_amount != null ? p.disc_amount : 0));
          gray.textContent = p.disc_amount != null
            ? "$" + this.numberWithCommas(p.disc_amount)
            : "";
          const red = creEl("div", "bundle-sem-pop-up-price-text-red");
          red.setAttribute("data-addon", "discount-price");
          red.setAttribute("data-api-discount-price", String(p.amount != null ? p.amount : 0));
          red.textContent = p.amount != null
            ? "$" + this.numberWithCommas(p.amount)
            : "";
          const desc = creEl("div", "bundle-sem-dec-small");
          var programDesc = (p.desc || "").trim();
          desc.setAttribute("data-api-desc", programDesc);
          desc.textContent = programDesc;
          if (i === 0) {
            const grayWrap = creEl("div", "banner-price");
            grayWrap.appendChild(gray);
            programCard.appendChild(grayWrap);

            const dividerWrap = creEl("div", "banner-divider-wapper");
            const innerDivider = creEl("div", "vertical-divider");
            const priceWrap = creEl("div", "banner-price");
            priceWrap.appendChild(red);
            priceWrap.appendChild(desc);
            dividerWrap.appendChild(innerDivider);
            dividerWrap.appendChild(priceWrap);
            programCard.appendChild(dividerWrap);
          } else {
            programCard.appendChild(gray);
            programCard.appendChild(red);
            programCard.appendChild(desc);
          }

          this._bindUpsellSelection(input, p, programCard);

          wrap.appendChild(programCard);
          if (i < programs.length - 1) {
            const plusBlock = creEl("div", "plus-icon-wrapper");
            const plusP = creEl("p", "plus-icon");
            plusP.textContent = "+";
            plusBlock.appendChild(plusP);
            wrap.appendChild(plusBlock);
          }
        });
      });
    }

	// Shared selection behavior for list rows and banner price cards (card rows are not clickable; use Add to Cart in the new banner)
	_bindUpsellSelection(input, programData, borderEl) {
      const $this = this;
      input.addEventListener("change", (event) => {
        event.preventDefault();
        this._upsellInteracted = true;
        if (event.target.checked) {
          if (!this.$selectedProgram.includes(programData)) {
            this.$selectedProgram.push(programData);
          }
          borderEl.classList.add("border-brown-red");
        } else {
          this.$selectedProgram = this.$selectedProgram.filter(
            (program) => program.upsellProgramId !== programData.upsellProgramId
          );
          borderEl.classList.remove("border-brown-red");
        }

        const allCheckboxes = document.querySelectorAll("[programDetailId]");
        allCheckboxes.forEach((checkbox) => {
          if (checkbox.getAttribute("programDetailId") == programData.upsellProgramId) {
            checkbox.checked = event.target.checked;
            const cardContainerEl = checkbox.closest(
              ".bundle-sem-content-flex-container, .banner-price-info-card"
            );
            cardContainerEl?.classList.toggle("border-brown-red", event.target.checked);
          }
        });

        if (this.$coreData && this.$coreData._baseAmount != null) {
          var coreId = this.$coreData.upsellProgramId;
          var hasAnyUpsell = this.$selectedProgram.some(function (p) {
            return p && p.upsellProgramId !== coreId;
          });
          this.$coreData.amount = hasAnyUpsell
            ? this.$coreData._bundleDiscountedAmount
            : this.$coreData._baseAmount;
        }

        $this.updateAmount(event.target.value);
        $this._syncWineRedBannerButtonLabels();
      });
      if (input.checked) {
        borderEl.classList.add("border-brown-red");
      }
    }

	// Creates a single bundle program card — new layout only: same as renderBannerPriceLayout (one banner-price-info-card, no left title/checkbox column)
	createBundleCard(singleBundleData, type="upsell", position="", coreData) {
      var flexContainer = creEl("div", "bundle-sem-content-flex-container");
      if (type !== "upsell") flexContainer.classList.add("border-brown-red");

      var input = creEl("input", "bundle-sem-checkbox bundleProgram");
      if (type !== "upsell") {
        input = creEl("input", "bundle-sem-checkbox");
      }
      input.type = "checkbox";
      input.name = "bundle-sem";
      input.setAttribute("programDetailId", singleBundleData.upsellProgramId);
      input.value = singleBundleData.amount != null && singleBundleData.amount !== ""
        ? String(singleBundleData.amount)
        : (type === "upsell" ? "0" : "3350");
      input.style.display = "none";
      if (type !== "upsell") {
        input.checked = true;
        input.setAttribute("disabled", true);
      }

      const priceCard = creEl("div", "banner-price-info-card");
      priceCard.appendChild(input);

      if (type === "upsell") {
        const gray = creEl("div", "bundle-sem-popup-price-gray-del");
        gray.setAttribute("data-addon", "price");
        gray.textContent = singleBundleData.disc_amount != null
          ? "$" + this.numberWithCommas(singleBundleData.disc_amount)
          : "";
        const red = creEl("div", "bundle-sem-pop-up-price-text-red");
        red.setAttribute("data-addon", "discount-price");
        red.textContent = singleBundleData.amount != null
          ? "$" + this.numberWithCommas(singleBundleData.amount)
          : "";
        const desc = creEl("div", "bundle-sem-dec-small");
        desc.textContent = (singleBundleData.desc || "").trim();

        priceCard.appendChild(gray);
        priceCard.appendChild(red);
        priceCard.appendChild(desc);
        this._bindUpsellSelection(input, singleBundleData, priceCard);
      } else {
        const totalGray = creEl("div", "bundle-sem-popup-price-gray-del");
        totalGray.setAttribute("data-addon", "price");
        totalGray.textContent = singleBundleData.disc_amount
          ? "$" + this.numberWithCommas(singleBundleData.disc_amount)
          : "$3,770";
        const totalRed = creEl("div", "bundle-sem-pop-up-total-price-text");
        totalRed.setAttribute("data-addon", "discount-price");
        const coreAmt = singleBundleData._bundleDiscountedAmount
          ? singleBundleData._bundleDiscountedAmount
          : singleBundleData.amount;
        totalRed.textContent = coreAmt
          ? "$" + this.numberWithCommas(coreAmt)
          : "$3,350";
        const desc = creEl("div", "bundle-sem-dec-small");
        desc.textContent = (singleBundleData.desc || "").trim() ||
          "Last Year's Locked-In Tuition + $50 Off | Full-Day Enrollment";

        if (singleBundleData.original_desc_amount) {
          priceCard.appendChild(totalGray);
        }
        priceCard.appendChild(totalRed);
        priceCard.appendChild(desc);
        if (input.checked) {
          priceCard.classList.add("border-brown-red");
        }
      }

      flexContainer.appendChild(priceCard);
      return flexContainer;
    }

    // Upsells the year-long banner auto-adds (excludes same-label-as-core rows).
    _getBannerAutoUpsellPrograms() {
      const coreLabel = String((this.$coreData && this.$coreData.label) || "").trim().toLowerCase();
      return (Array.isArray(this.$suppPro) ? this.$suppPro : []).filter((program) => {
        if (!program || program.upsellProgramId == null) {
          return false;
        }
        if (coreLabel) {
          var label = String(program.label || "").trim().toLowerCase();
          if (label === coreLabel) {
            return false;
          }
        }
        return true;
      });
    }

    _syncWineRedBannerButtonLabels() {
      const coreId = this.$coreData && this.$coreData.upsellProgramId;
      const selectedById = new Set(
        (Array.isArray(this.$selectedProgram) ? this.$selectedProgram : [])
          .map((program) => program && program.upsellProgramId)
          .filter((id) => id != null)
      );
      const bannerProgramIds = this._getBannerAutoUpsellPrograms()
        .map((p) => p && p.upsellProgramId)
        .filter((id) => id != null && id !== coreId);
      const allSelected =
        bannerProgramIds.length > 0 &&
        bannerProgramIds.every((id) => selectedById.has(id));

      document.querySelectorAll(".Button-wine-red, .button-wine-red").forEach((button) => {
        button.innerHTML = allSelected ? "Remove" : "Add to Cart";
        button.classList.toggle("gray", allSelected);
      });
    }

    // Disables or enables the "Add to Cart" / "Update Cart" button
    disableEnableBuyNowButton() {
      const buyNowButton = document.querySelectorAll(
        ".add-to-cart, .bundle-add-to-cart, .Button-wine-red, .button-wine-red"
      );
      const upsellCount = this._getSelectedUpsellCount();
      buyNowButton.forEach((button) => {
        const isWine =
          button.classList.contains("Button-wine-red") ||
          button.classList.contains("button-wine-red");
        if (isWine) {
          return;
        }
        if (upsellCount === 0) {
          button.innerHTML = "Add to Cart";
          button.style.pointerEvents = "auto";
          button.disabled = false;
        } else {
          button.innerHTML = "Update Cart";
        }
      });
      this._syncWineRedBannerButtonLabels();
    }

	// Displays the semester bundle modal
	showSemesterBundleModal(forceOpen) {
      const hasValidUpsells = this._getBannerAutoUpsellPrograms().length > 0;
      if (!hasValidUpsells) {
        this.hideUpsellModalAndData();
        return;
      }
      const check_semester_bundle = this.checkSemesterBundleModalOpen();
      if (check_semester_bundle) {
        if (forceOpen === true) {
          // Learn More should always open the modal regardless of cookie/selection state.
        } else {
          return;
        }
      }
  
      const semesterBundleModal = document.getElementById(
        "semester-bundle-modal"
      );
      if (!semesterBundleModal) {
        return;
      }
      semesterBundleModal.classList.add("show");
      semesterBundleModal.style.display = "flex";
      this.syncBannerPrices();
    }
    // Sets up event listeners for "No Thanks" and close buttons on the modal
    noThanksEvent() {
      var $this = this;
      const semesterBundleModal = document.getElementById(
        "semester-bundle-modal"
      );
  
      const learnMore = document.getElementById("learn-more");
      if (!this._modalCloseDelegatedBound) {
        document.addEventListener("click", (event) => {
          const closeTarget = event.target.closest(".upsell-close-link, [data-modal='close']");
          if (!closeTarget) return;
          event.preventDefault();
          $this.closeModal(semesterBundleModal);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
        this._modalCloseDelegatedBound = true;
      }
	  
	  // data-upSell="learn-more"
      if (learnMore) {
        learnMore.addEventListener("click", function (event) {
		  event.preventDefault()
          $this.showSemesterBundleModal(true);
        });
      }
      if (!this._learnMoreDelegatedBound) {
        document.addEventListener("click", function (event) {
          const learnMoreTarget = event.target.closest("#learn-more, [data-upSell='learn-more']");
          if (!learnMoreTarget) {
            return;
          }
          event.preventDefault();
          $this.showSemesterBundleModal(true);
        });
        this._learnMoreDelegatedBound = true;
      }
  
      //$this.addToCart();
      //$this.handleUpSellSelection();
    }
    // Closes a given modal
    closeModal(modal) {
      if (modal) {
        document.cookie = "bundleModalClosed=" + encodeURIComponent(new Date().toISOString()) + "; path=/";
        modal.classList.remove("show");
        modal.style.display = "none";
      }
    }
  
    // Checks if the semester bundle modal should be open based on cookies
    checkSemesterBundleModalOpen() {
      let isOpen = false;
      // Direct check with checkbox with bundleProgram class
      const bundleCheckbox = document.querySelector(".bundleProgram");
      if (bundleCheckbox && bundleCheckbox.checked) {
        isOpen = true;
      }
      // check summerBundleModalClosed cookie date time for 1 hour. no need to show if less then 1 hour
      const summerBundleModalClosed = document.cookie
        .split("; ")
        .find((row) => row.startsWith("summerBundleModalClosed="));
      if (summerBundleModalClosed) {
        const closedTime = new Date(
          decodeURIComponent(summerBundleModalClosed.split("=")[1])
        );
        const currentTime = new Date();
        const oneHour = 60 * 60 * 1000;
        if (currentTime - closedTime < oneHour) {
          isOpen = true;
        }
      }
      return isOpen;
    }

	// Updates prices for card payments to include fees
	updatePriceForCardPayment() {
      var $this = this;
      let paymentTab = document.querySelectorAll(".checkout-tab-link");
      let totalDepositPrice = document.querySelectorAll(
        "[data-stripe='totalDepositPrice']"
      );
      for (let i = 0; i < paymentTab.length; i++) {
        paymentTab[i].addEventListener("click", function (e) {
          e.preventDefault()
          let tab = paymentTab[i].getAttribute("data-w-tab");
          // Render the payment-area total from shared DOM state. This is the
          // single source of truth, so multiple bound listeners (duplicate
          // Webflow symbols / multiple class instances) all produce the same
          // correct value instead of clobbering each other with stale data.
          // Force=true because a tab click is explicit user intent to see the
          // ACH vs card price, even before any upsell has been selected.
          $this.applyTotalsForTab(tab, true);

          // Addon sidebar prices still need a per-tab refresh (fee vs. no fee).
          let addonDepositPrices = document.querySelectorAll(
            "[data-stripe='addon-deposit-price']"
          );
          if (addonDepositPrices.length > 0) {
            var totalsForAddon = $this.computeDisplayedTotals();
            var addonValue = (tab === "Tab 2") ? totalsForAddon.cardTotal : totalsForAddon.achTotal;
            addonDepositPrices.forEach(addonDepositPrice => {
              addonDepositPrice.innerHTML = "$" + $this.numberWithCommas(addonValue.toFixed(2));
            });
          }
  
          // Per-row addon prices ([data-stripe='addon_price']) are now handled
          // inside applyTotalsForTab via renderAddonRowPrices() to keep every
          // selection change AND every tab click in sync.
        });
      }
      //data-stripe="totalDepositPrice"
    }

	getDisplayedCheckoutAmount() {
		var totalDepositPriceEl = document.querySelector("[data-stripe='totalDepositPrice']");
		if (!totalDepositPriceEl) return 0;
		var rawText = (totalDepositPriceEl.textContent || totalDepositPriceEl.innerText || "").trim();
		if (!rawText) {
			rawText = totalDepositPriceEl.getAttribute("data-stripe-price") || "0";
		}
		var amount = parseFloat(String(rawText).replace(/[^0-9.]/g, ""));
		return isNaN(amount) ? 0 : amount;
	}

	getCurrentPaymentTab() {
		// "Tab 2" = card, "Tab 1" = ACH (Webflow's data-w-tab naming).
		var activeTab = document.querySelector(".checkout-tab-link.w--current");
		if (activeTab) {
			var attr = activeTab.getAttribute("data-w-tab");
			if (attr) return attr;
		}
		return "Tab 1";
	}

	computeDisplayedTotals() {
		// Reads totals from the SHARED DOM state so the computation is correct even if
		// multiple CheckOutWebflow instances exist (Webflow symbol duplication can cause
		// this) and their private $selectedProgram arrays are out of sync.
		// #totalAmount is maintained by updateAmount; #suppProIds holds the latest ids.
		var totalAmountEl = document.getElementById("totalAmount");
		var suppProIdsEl = document.getElementById("suppProIds");
		var achTotal = 0;
		if (totalAmountEl && totalAmountEl.value) {
			achTotal = parseFloat(String(totalAmountEl.value).replace(/,/g, ""));
			if (isNaN(achTotal)) achTotal = 0;
		}
		var programCount = 1; // core is always counted for the per-program card fee.
		if (suppProIdsEl && suppProIdsEl.value) {
			try {
				var ids = JSON.parse(suppProIdsEl.value);
				if (Array.isArray(ids)) {
					var unique = Array.from(new Set(ids.filter(id => id !== null && id !== undefined)));
					if (unique.length > 0) programCount = unique.length;
				}
			} catch (e) { /* keep default */ }
		}
		var cardTotal = this._cardDollarsFromAchTotal(achTotal, programCount);
		return { achTotal: achTotal, cardTotal: cardTotal, programCount: programCount };
	}

	applyTotalsForTab(tabName, force) {
		// Single renderer for the payment-area total. Called from both updateAmount
		// (on every selection change) AND the tab click handler, so the UI updates
		// immediately regardless of which instance's listener fires.
		var totals = this.computeDisplayedTotals();
		// Don't override the visible price until the user has actually toggled
		// an upsell checkbox OR clicked a payment tab (force=true). Tab clicks
		// are explicit user intent to see the card-vs-ACH price, so they always
		// paint even before any upsell is selected. We still refresh the per-row
		// addon prices (they only render anything when upsells exist in the
		// sidebar, so that part is a no-op on initial load).
		if (!this._upsellInteracted && force !== true) {
			this.renderAddonRowPrices(tabName);
			return;
		}
		var amountToShow = (tabName === "Tab 2") ? totals.cardTotal : totals.achTotal;
		var formatted = this.numberWithCommas(amountToShow.toFixed(2));
		document.querySelectorAll("[data-stripe='totalDepositPrice']").forEach(function (el) {
			el.innerHTML = "$" + formatted;
			el.setAttribute("data-stripe-price", formatted);
		});
		var grayElem = document.querySelector(".current-price-gray");
		if (grayElem) {
			grayElem.innerHTML = "$" + formatted;
		}
		// Also refresh the per-row addon prices in the sidebar (data-stripe="addon_price").
		// displaySelectedSuppPrograms renders these with the raw ACH value, so when we're
		// on the card tab we have to re-apply the per-program fee here too. Without this
		// the "Remove / Fall / $amount" row stays stuck on ACH pricing when the card tab
		// is active.
		this.renderAddonRowPrices(tabName);
	}

	// Parse a displayed price string into a numeric amount.
	_parsePriceAmount(text) {
		var amount = parseFloat(String(text || "").replace(/[^0-9.]/g, ""));
		return isNaN(amount) ? null : amount;
	}

	// Format a stored API numeric amount for banner display.
	_formatApiBannerPrice(apiAmount) {
		var parsed = parseFloat(String(apiAmount || 0).replace(/,/g, ""));
		if (isNaN(parsed)) return "";
		return this._formatBannerDisplayPrice(parsed);
	}

	// Match Webflow banner style — whole dollars omit decimals.
	_formatBannerDisplayPrice(amount, preferText) {
		if (preferText) {
			var fromText = this._parsePriceAmount(preferText);
			if (fromText != null) {
				return this._formatBannerDisplayPrice(fromText);
			}
			return String(preferText).trim();
		}
		var parsed = parseFloat(String(amount || 0).replace(/,/g, ""));
		if (isNaN(parsed)) return "";
		if (Math.abs(parsed - Math.round(parsed)) < 0.005) {
			return "$" + this.numberWithCommas(String(Math.round(parsed)));
		}
		return "$" + this.numberWithCommas(parsed.toFixed(2));
	}

	// True when a computed amount differs from the stored API baseline.
	_priceDiffersFromApi(computedAmount, apiNumeric) {
		if (computedAmount == null || isNaN(apiNumeric)) return false;
		return Math.abs(computedAmount - apiNumeric) >= 0.005;
	}

	// Apply sidebar/API price to one banner price node; returns true when overridden.
	_syncBannerPriceElement(el, displayText, apiNumeric) {
		if (!el || isNaN(apiNumeric)) return false;
		var apiFormatted = this._formatApiBannerPrice(apiNumeric);
		if (!displayText) {
			el.textContent = apiFormatted;
			return false;
		}
		var displayAmount = this._parsePriceAmount(displayText);
		if (displayAmount == null || !this._priceDiffersFromApi(displayAmount, apiNumeric)) {
			el.textContent = apiFormatted;
			return false;
		}
		el.textContent = this._formatBannerDisplayPrice(displayAmount, displayText);
		return true;
	}

	// Base deposit for the core Summer row (e.g. half-payment $1,145).
	_getCoreBasePriceForBanner() {
		if (this.$coreData && this.$coreData._baseAmount != null) {
			var coreBase = parseFloat(String(this.$coreData._baseAmount).replace(/,/g, ""));
			if (!isNaN(coreBase) && coreBase > 0) {
				return this._formatBannerDisplayPrice(coreBase);
			}
		}
		var baseDeposit = this._getBaseCoreDepositAmount();
		if (baseDeposit > 0) {
			return this._formatBannerDisplayPrice(baseDeposit);
		}
		return null;
	}

	// Read sidebar order-detail prices keyed by program id and label.
	_buildSidebarPriceLookup() {
		var $this = this;
		var byId = {};
		var byLabel = {};
		document.querySelectorAll(
			"#add-on-program-desktop .cart-grid-wrapper, #add-on-program-mobile .cart-grid-wrapper"
		).forEach(function (row) {
			var priceEl = row.querySelector('[data-stripe="addon_price"]');
			if (!priceEl) return;
			// Banner always uses ACH base from addon-price, not card-tab display text.
			var addonBase = priceEl.getAttribute("addon-price");
			var displayed = "";
			if (addonBase) {
				var baseAmt = parseFloat(String(addonBase).replace(/,/g, ""));
				if (!isNaN(baseAmt)) {
					displayed = $this._formatBannerDisplayPrice(baseAmt);
				}
			}
			if (!displayed) {
				displayed = (priceEl.textContent || priceEl.innerHTML || "").trim();
			}
			if (!displayed) return;
			var programId = priceEl.getAttribute("data-program-detail-id");
			if (programId) {
				byId[programId] = displayed;
			}
			var label = priceEl.getAttribute("data-program-label");
			if (!label) {
				var labelEl = row.querySelector(".bundle-semester");
				label = labelEl
					? String(labelEl.textContent || "").trim().toLowerCase()
					: "";
			}
			if (label) {
				byLabel[label] = displayed;
			}
		});
		return { byId: byId, byLabel: byLabel };
	}

	// Resolve the live Summer/core price shown in order details.
	_getCoreDisplayPrice(lookup) {
		var coreId = this.$coreData && this.$coreData.upsellProgramId;
		if (coreId != null && lookup.byId[String(coreId)]) {
			return lookup.byId[String(coreId)];
		}
		var coreLabel = String((this.$coreData && this.$coreData.label) || "summer")
			.trim()
			.toLowerCase();
		if (lookup.byLabel[coreLabel]) {
			return lookup.byLabel[coreLabel];
		}
		// Bare checkout: use the Webflow deposit total (e.g. half-payment amount).
		if (!this._hasAnyUpsellSelected()) {
			var totalDepositEl = document.querySelector("[data-stripe='totalDepositPrice']");
			if (totalDepositEl) {
				var totalText = (totalDepositEl.textContent || totalDepositEl.innerText || "").trim();
				if (totalText) {
					return totalText;
				}
				var stripePrice = totalDepositEl.getAttribute("data-stripe-price");
				if (stripePrice) {
					return "$" + this.numberWithCommas(String(stripePrice).replace(/,/g, ""));
				}
			}
		}
		if (this.$coreData && this.$coreData.amount != null && this.$coreData.amount !== "") {
			return this._formatApiBannerPrice(this.$coreData.amount);
		}
		return null;
	}

	// Match a banner card to the sidebar price for the same program or core slot.
	_resolveBannerSidebarPrice(card, lookup, coreDisplayPrice) {
		var input = card.querySelector("[programDetailId]");
		if (!input) return null;
		var programId = input.getAttribute("programDetailId");
		if (programId && lookup.byId[programId]) {
			return lookup.byId[programId];
		}
		var label = card.getAttribute("data-program-label");
		if (label && lookup.byLabel[label]) {
			return lookup.byLabel[label];
		}
		if (card.getAttribute("data-banner-core-slot") === "true" && coreDisplayPrice) {
			return coreDisplayPrice;
		}
		return null;
	}

	// Drop the full-day enrollment suffix when core uses deposit pricing.
	_trimFullEnrollmentDesc(text) {
		if (!text) return text;
		var parts = String(text).split(/\s*\|\s*/);
		if (parts.length < 2) return text;
		var suffix = parts[parts.length - 1];
		if (/full[\s-]*day|full[\s-]*enrollment|\bfull\b/i.test(suffix)) {
			return parts.slice(0, -1).join(" | ").trim();
		}
		return text;
	}

	// Toggle core card desc between API text and deposit (no full-day) text.
	_updateCoreBannerDesc(card, stripFullDay) {
		var desc = card.querySelector(".bundle-sem-dec-small");
		if (!desc) return;
		var apiDesc = desc.getAttribute("data-api-desc");
		if (!apiDesc) {
			apiDesc = (desc.textContent || "").trim();
			desc.setAttribute("data-api-desc", apiDesc);
		}
		desc.textContent = stripFullDay
			? this._trimFullEnrollmentDesc(apiDesc)
			: apiDesc;
	}

	// Reset every banner price node back to the API values from renderBannerPriceLayout.
	_restoreBannerApiPrices() {
		var $this = this;
		document.querySelectorAll(
			".banner-price-flex-wapper .bundle-sem-dec-small, .banner-price-flex-wrapper .bundle-sem-dec-small"
		).forEach(function (el) {
			var apiDesc = el.getAttribute("data-api-desc");
			if (apiDesc) {
				el.textContent = apiDesc;
			}
		});
		document.querySelectorAll(
			".banner-price-flex-wapper [data-addon='price'], .banner-price-flex-wrapper [data-addon='price']"
		).forEach(function (el) {
			var apiVal = parseFloat(el.getAttribute("data-api-price") || "");
			if (!isNaN(apiVal)) {
				el.textContent = $this._formatApiBannerPrice(apiVal);
				el.style.display = "";
			}
		});
		document.querySelectorAll(
			".banner-price-flex-wapper [data-addon='discount-price'], .banner-price-flex-wrapper [data-addon='discount-price']"
		).forEach(function (el) {
			var apiVal = parseFloat(el.getAttribute("data-api-discount-price") || "");
			if (!isNaN(apiVal)) {
				el.textContent = $this._formatApiBannerPrice(apiVal);
			}
		});
	}

	// Core row preview: base deposit gray + $50 bundle discount on red.
	_getCoreBundlePreviewPrices() {
		var base = this._parsePriceAmount(this._getCoreBasePriceForBanner());
		if (base == null || base <= 0) {
			base = this._getBaseCoreDepositAmount();
		}
		if (!base || base <= 0) return null;
		var discount = parseFloat(
			String((this.$coreData && this.$coreData._bundleDiscount) || 0).replace(/,/g, "")
		);
		if (isNaN(discount)) discount = 0;
		var discounted = base - discount;
		return {
			gray: this._formatBannerDisplayPrice(base),
			red: this._formatBannerDisplayPrice(discounted)
		};
	}

	// Sum banner card prices into the total-info-card only when totals differ from API.
	_sumBannerWrapperTotals(wrap) {
		var $this = this;
		var totalCard = wrap.querySelector(".banner-price-total-info-card");
		if (!totalCard) return false;
		var totalGray = totalCard.querySelector('[data-addon="price"]');
		var totalRed = totalCard.querySelector('[data-addon="discount-price"]');
		var apiDiscTotal = totalGray
			? parseFloat(totalGray.getAttribute("data-api-price") || "")
			: NaN;
		var apiAmountTotal = totalRed
			? parseFloat(totalRed.getAttribute("data-api-discount-price") || "")
			: NaN;
		var discTotal = 0;
		var amountTotal = 0;
		wrap.querySelectorAll(".banner-price-info-card").forEach(function (card) {
			var grayEl = card.querySelector('[data-addon="price"]');
			var redEl = card.querySelector('[data-addon="discount-price"]');
			if (grayEl && grayEl.style.display !== "none") {
				var grayVal = $this._parsePriceAmount(grayEl.textContent);
				if (grayVal != null) discTotal += grayVal;
			}
			if (redEl) {
				var redVal = $this._parsePriceAmount(redEl.textContent);
				if (redVal != null) amountTotal += redVal;
			}
		});
		var totalsSynced = false;
		if (totalGray && !isNaN(apiDiscTotal)) {
			if ($this._priceDiffersFromApi(discTotal, apiDiscTotal)) {
				totalGray.textContent = $this._formatBannerDisplayPrice(discTotal);
				totalsSynced = true;
			} else {
				totalGray.textContent = $this._formatApiBannerPrice(apiDiscTotal);
			}
			totalGray.style.display = "";
		}
		if (totalRed && !isNaN(apiAmountTotal)) {
			if ($this._priceDiffersFromApi(amountTotal, apiAmountTotal)) {
				totalRed.textContent = $this._formatBannerDisplayPrice(amountTotal);
				totalsSynced = true;
			} else {
				totalRed.textContent = $this._formatApiBannerPrice(apiAmountTotal);
			}
		}
		if (totalsSynced) {
			this._toggleBannerGrayStrike(totalGray, totalRed);
		}
		return totalsSynced;
	}

	// Preview bundle savings before Add to Cart: $1,145→$1,095 + Fall $1,590 = $2,685.
	_applyBundlePreviewPrices() {
		var $this = this;
		var corePreview = this._getCoreBundlePreviewPrices();
		var anyPriceSynced = false;
		this._restoreBannerApiPrices();
		document.querySelectorAll(".banner-price-info-card").forEach(function (card) {
			if (card.getAttribute("data-banner-core-slot") !== "true" || !corePreview) {
				return;
			}
			var grayEl = card.querySelector('[data-addon="price"]');
			var redEl = card.querySelector('[data-addon="discount-price"]');
			var cardSynced = false;
			if (grayEl) {
				var apiGray = parseFloat(grayEl.getAttribute("data-api-price") || "");
				if ($this._syncBannerPriceElement(grayEl, corePreview.gray, apiGray)) {
					cardSynced = true;
				}
			}
			if (redEl) {
				var apiRed = parseFloat(redEl.getAttribute("data-api-discount-price") || "");
				if ($this._syncBannerPriceElement(redEl, corePreview.red, apiRed)) {
					cardSynced = true;
				}
			}
			if (cardSynced) {
				anyPriceSynced = true;
				$this._toggleBannerGrayStrike(grayEl, redEl);
				$this._updateCoreBannerDesc(card, true);
			}
		});
		if (!anyPriceSynced) {
			return;
		}
		document.querySelectorAll(
			".banner-price-flex-wapper, .banner-price-flex-wrapper"
		).forEach(function (wrap) {
			$this._sumBannerWrapperTotals(wrap);
		});
	}

	// Keep banner prices on API data unless sidebar shows a different amount.
	syncBannerPrices() {
		var $this = this;

		// No bundle in cart — show preview of savings if a second program is added.
		if (!this._hasAnyUpsellSelected()) {
			this._applyBundlePreviewPrices();
			return;
		}

		var lookup = this._buildSidebarPriceLookup();
		var coreDisplayPrice = this._getCoreDisplayPrice(lookup);
		var corePreview = this._getCoreBundlePreviewPrices();
		var coreBasePrice = corePreview ? corePreview.gray : this._getCoreBasePriceForBanner();
		var anyPriceSynced = false;

		document.querySelectorAll(".banner-price-info-card").forEach(function (card) {
			var redEl = card.querySelector('[data-addon="discount-price"]');
			var grayEl = card.querySelector('[data-addon="price"]');
			var isCoreSlot = card.getAttribute("data-banner-core-slot") === "true";
			var sidebarText = $this._resolveBannerSidebarPrice(card, lookup, coreDisplayPrice);
			var cardSynced = false;

			if (redEl) {
				var apiRed = parseFloat(redEl.getAttribute("data-api-discount-price") || "");
				if ($this._syncBannerPriceElement(redEl, sidebarText, apiRed)) {
					anyPriceSynced = true;
					cardSynced = true;
				}
			}

			if (grayEl && isCoreSlot && coreBasePrice) {
				var apiGray = parseFloat(grayEl.getAttribute("data-api-price") || "");
				if ($this._syncBannerPriceElement(grayEl, coreBasePrice, apiGray)) {
					anyPriceSynced = true;
					cardSynced = true;
				}
				$this._toggleBannerGrayStrike(grayEl, redEl);
			}

			if (isCoreSlot && cardSynced) {
				$this._updateCoreBannerDesc(card, true);
			}
		});

		if (!anyPriceSynced) {
			this._restoreBannerApiPrices();
			return;
		}

		document.querySelectorAll(
			".banner-price-flex-wapper, .banner-price-flex-wrapper"
		).forEach(function (wrap) {
			$this._sumBannerWrapperTotals(wrap);
		});
	}

	// Hide gray strike when it matches the red price to avoid stacked duplicate totals.
	_toggleBannerGrayStrike(grayEl, redEl) {
		if (!grayEl || !redEl) return;
		var grayAmt = this._parsePriceAmount(grayEl.textContent);
		var redAmt = this._parsePriceAmount(redEl.textContent);
		if (grayAmt != null && redAmt != null && Math.abs(grayAmt - redAmt) < 0.005) {
			grayEl.style.display = "none";
			return;
		}
		grayEl.style.display = "";
	}

	renderAddonRowPrices(tabName) {
		var $this = this;
		var addonRowPrices = document.querySelectorAll("[data-stripe='addon_price']");
		if (!addonRowPrices.length) return;
		addonRowPrices.forEach(function (el) {
			var raw = el.getAttribute("addon-price");
			if (!raw) return;
			var base = parseFloat(String(raw).replace(/,/g, "").replace(/\$/g, ""));
			if (isNaN(base)) return;
			var value = (tabName === "Tab 2") ? (base + 0.3) / 0.971 : base;
			el.innerHTML = "$" + $this.numberWithCommas(value.toFixed(2));
		});
	}

	getRequestAmounts() {
		// Mirror the exact formulas used by updatePriceForCardPayment so the payload matches
		// what the user sees on screen. cardAmount applies the (+0.30)/0.971 fee per selected
		// program (matching Tab 2's rendering), not once on the combined base.
		var selectedPrograms = this.$selectedProgram || [];
		var coreProgramId = (this.$coreData && this.$coreData.upsellProgramId) || 99;

		var parseAmount = function (program) {
			var amount = parseFloat(String((program && program.amount) || 0).replace(/,/g, ""));
			return isNaN(amount) ? 0 : amount;
		};
		var achFee = function (amount) {
			return amount;
		};
		var cardFee = function (amount) {
			return (amount + 0.3) / 0.971;
		};

		var coreProgram = selectedPrograms.find(p => p && p.upsellProgramId === coreProgramId) || this.$coreData || null;
		var upsellPrograms = selectedPrograms.filter(p => p && p.upsellProgramId !== coreProgramId);

		// Core base amount (falls back to core input / memberData.achAmount when selectedPrograms
		// was cleared before payload time).
		var coreBaseAch = coreProgram ? parseAmount(coreProgram) : 0;
		if (coreBaseAch <= 0) {
			var coreProductPriceEl = document.getElementById("core_product_price");
			if (coreProductPriceEl && coreProductPriceEl.value) {
				var coreVal = parseFloat(String(coreProductPriceEl.value).replace(/,/g, ""));
				if (!isNaN(coreVal) && coreVal > 0) coreBaseAch = coreVal;
			}
		}
		if (coreBaseAch <= 0 && this.memberData && this.memberData.achAmount) {
			var memberVal = parseFloat(String(this.memberData.achAmount).replace(/,/g, ""));
			if (!isNaN(memberVal) && memberVal > 0) coreBaseAch = memberVal;
		}

		var achBaseAmount = achFee(coreBaseAch);
		// Core card is Mongo cardPrice; add-ons still use the old per-item fee.
		var cardBaseAmount = this._catalogCardDollars > 0
			? this._catalogCardDollars
			: cardFee(coreBaseAch);
		var achUpsellAmount = upsellPrograms.reduce((total, program) => total + achFee(parseAmount(program)), 0);
		var cardUpsellAmount = upsellPrograms.reduce((total, program) => total + cardFee(parseAmount(program)), 0);

		var achSum = achBaseAmount + achUpsellAmount;
		var cardSum = cardBaseAmount + cardUpsellAmount;

		var result = {
			ach: achSum,
			card: cardSum,
			achBaseAmount: achBaseAmount,
			cardBaseAmount: cardBaseAmount,
			achUpsellAmount: achUpsellAmount,
			cardUpsellAmount: cardUpsellAmount,
			hasUpsells: upsellPrograms.length > 0
		};
		return result;
	}

	getCheckoutRequestAmount() {
		var totalDepositPriceEl = document.querySelector("[data-stripe='totalDepositPrice']");
		var displayAmount = this.getDisplayedCheckoutAmount();
		var attrAmount = 0;
		var selectedProgramAmount = this.$selectedProgram.reduce((total, program) => {
			var amount = parseFloat(String(program.amount || 0).replace(/,/g, ""));
			return total + (isNaN(amount) ? 0 : amount);
		}, 0);
		if (totalDepositPriceEl) {
			attrAmount = parseFloat(
				String(totalDepositPriceEl.getAttribute("data-stripe-price") || "0").replace(/[^0-9.]/g, "")
			);
		}
		var requestAmount = displayAmount;
		if (selectedProgramAmount > 0) {
			requestAmount = selectedProgramAmount;
		}
		if (isNaN(requestAmount) || requestAmount <= 0) {
			requestAmount = attrAmount;
		}
		if ((isNaN(requestAmount) || requestAmount <= 0) && this.memberData && this.memberData.achAmount) {
			requestAmount = parseFloat(String(this.memberData.achAmount).replace(/[^0-9.]/g, ""));
		}
		if (isNaN(requestAmount)) requestAmount = 0;
		var formattedStripe = this.numberWithCommas(parseFloat(requestAmount).toFixed(2));
		document.querySelectorAll("[data-stripe='totalDepositPrice']").forEach(function (el) {
			el.setAttribute("data-stripe-price", formattedStripe);
		});
		return requestAmount;
	}

	setCreditModalBaseAmount(amount) {
		const grayElem = document.querySelector(".current-price-gray");
		if (grayElem) {
			grayElem.innerHTML = "$" + this.numberWithCommas(parseFloat(amount || 0).toFixed(2));
		}
	}
}
