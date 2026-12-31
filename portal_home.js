// Portal home page: logic for redirecting users to the dashboard after logging in
document.addEventListener("DOMContentLoaded", function () {
  var memberstack = localStorage.getItem("memberstack");
  if (!memberstack) {
    window.location.href = window.location.origin + "/log-in";
    return;
  }

  var memberstackData;
  try {
    memberstackData = JSON.parse(memberstack);
  } catch (e) {
    window.location.href = window.location.origin + "/log-in";
    return;
  }

  var webflowMemberId =
    window.globalMemberId ||
    (memberstackData.information && memberstackData.information.id) ||
    memberstackData.id;
  if (!webflowMemberId) {
    window.location.href = window.location.origin + "/log-in";
    return;
  }
  // 2.0 members have no information blob until bdc-auth writes the compat shape.
  if (!memberstackData.information) {
    memberstackData.information = {
      id: webflowMemberId,
      email: (memberstackData.auth && memberstackData.auth.email) || memberstackData.email || "",
    };
  }

  var memberPageUrl = window.location.origin + "/portal/dashboard";
  var signupDate = new Date(
    memberstackData.membership && memberstackData.membership.signupDate
  );
  var today = new Date();
  var diffTime = Math.abs(today - signupDate);
  var diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  function isUserSignUp(i) {
    if (diffDays <= 1) {
      fetch(memberPageUrl, { cache: "no-cache" }).then(function (data) {
        if (data.status == 200) {
          memberstackData.uniqueContent = "members/" + webflowMemberId;
          memberstackData.information["student-first-name"] = "test";
          memberstackData.information["student-last-name"] = "test";
          memberstackData.information.email = memberstackData.email;
          memberstackData.information["webflow-member-id"] = webflowMemberId;
  
          localStorage.setItem("_ms-mem", JSON.stringify(memberstackData));
          setTimeout(function () {
            localStorage.removeItem("redirect_url");
            location.href = memberPageUrl;
          }, 3000);
        } else {
          i++;
          isUserSignUp(i);
        }
      }).catch(function () {
        // Dashboard HTML can fail while the new member record is still publishing.
        setTimeout(function () {
          isUserSignUp(i + 1);
        }, 1000);
      });
    } else {
      localStorage.removeItem("redirect_url");
      window.location = memberPageUrl;
    }
  }

  if (localStorage.getItem("redirect_url") === null) {
    isUserSignUp(1);
  } else {
    var temp = localStorage.getItem("redirect_url");
    localStorage.removeItem("redirect_url");
    window.location = temp;
  }
});
