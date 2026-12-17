(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.getboostlyLeaderboard = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  function groupVerifiedPayments(payments) {
    const groups = [];
    const byHandle = new Map();
    const verifiedPayments = payments
      .filter(payment => payment.verified === true)
      .slice()
      .sort((a, b) => a.t - b.t);

    for (const payment of verifiedPayments) {
      const insta = typeof payment.insta === "string"
        ? payment.insta.trim().replace(/^@/, "").toLowerCase()
        : "";
      const yt = typeof payment.yt === "string"
        ? payment.yt.trim().replace(/^@/, "").toLowerCase()
        : "";
      const displayYt = typeof payment.yt === "string"
        ? payment.yt.trim().replace(/^@/, "")
        : "";
      const handles = [
        ...(insta ? [`instagram:${insta}`] : []),
        ...(yt ? [`youtube:${yt}`] : [])
      ];
      const matches = [...new Set(handles.map(handle => byHandle.get(handle)).filter(Boolean))]
        .sort((a, b) => a.firstT - b.firstT);

      let member;
      if (matches.length) {
        member = matches[0];
        for (const duplicate of matches.slice(1)) {
          member.amt += duplicate.amt;
          member.payments.push(...duplicate.payments);
          member.insta = member.insta || duplicate.insta;
          member.yt = member.yt || duplicate.yt;
          member.profilePhotoUrl = member.profilePhotoUrl || duplicate.profilePhotoUrl;
          member.t = Math.max(member.t, duplicate.t);
          groups.splice(groups.indexOf(duplicate), 1);
          for (const [handle, mapped] of byHandle) {
            if (mapped === duplicate) byHandle.set(handle, member);
          }
        }
      } else {
        member = {
          ...payment,
          insta,
          yt: displayYt,
          memberKey: insta || `yt:${yt}`,
          amt: 0,
          firstT: payment.t,
          payments: []
        };
        groups.push(member);
      }

      member.amt += payment.amt;
      member.payments.push(payment);
      member.insta = member.insta || insta;
      member.yt = member.yt || displayYt;
      member.profilePhotoUrl = payment.profilePhotoUrl || member.profilePhotoUrl;
      member.t = Math.max(member.t, payment.t);
      for (const handle of handles) byHandle.set(handle, member);
    }

    return groups;
  }

  return { groupVerifiedPayments };
});
