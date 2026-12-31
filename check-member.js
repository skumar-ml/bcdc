/*

Purpose: Lightweight membership verifier that hits the checkMemberExists API and fills status fields for MongoDB and Memberstack. exists_in_webflow stays in the response as false.

Brief Logic: Calls checkMemberExists API with Webflow member ID to verify member existence across different systems. Updates status fields in UI based on verification results.

Are there any dependent JS files: No

*/
class checkMember {
	// Initializes the checkMember class with Webflow member ID
	constructor(webflowMemberId){
		this.webflowMemberId = webflowMemberId;
		this.checkMemberData();
	}
	// Fetches data from the specified API endpoint
	async fetchData(url) {
		try {
			const response = await bdcFetch(`${url}`);
			if (!response.ok) {
			throw new Error('Network response was not ok');
			}
			const data = await response.json();
			return data;
		} catch (error) {
			console.error('Error fetching data:', error);
			return false;
		}
	}
	// Checks member existence across systems and updates UI fields
	async checkMemberData(){
		var checkMember = await this.fetchData(`${window.BDC_API.member}checkMemberExists/${this.webflowMemberId}`)
		if(checkMember){
			var exists_in_memberstack = document.getElementById('exists_in_memberstack')
			var exists_in_mongodb = document.getElementById('exists_in_mongodb')
			var exists_in_webflow = document.getElementById('exists_in_webflow')
			exists_in_memberstack.value = checkMember.exists_in_memberstack
			exists_in_mongodb.value = checkMember.exists_in_mongodb
			exists_in_webflow.value = checkMember.exists_in_webflow
		}
	}
}

