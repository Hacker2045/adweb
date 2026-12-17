const test = require("node:test");
const assert = require("node:assert/strict");
const { groupVerifiedPayments } = require("../leaderboard");

const payment = (overrides = {}) => ({
  name: "Asha",
  insta: "",
  yt: "",
  cat: "Women",
  amt: 100,
  t: 1,
  verified: true,
  ...overrides
});

test("adds repeat payments for the same Instagram or YouTube identity", () => {
  const members = groupVerifiedPayments([
    payment({ insta: "asha.01", yt: "AshaChannel", amt: 100, t: 1 }),
    payment({ insta: "", yt: "@ashachannel", amt: 300, t: 2, name: "Asha New" }),
    payment({ insta: "@ASHA.01", yt: "", amt: 50, t: 3 })
  ]);

  assert.equal(members.length, 1);
  assert.equal(members[0].amt, 450);
  assert.equal(members[0].payments.length, 3);
  assert.equal(members[0].name, "Asha");
  assert.equal(members[0].memberKey, "asha.01");
  assert.equal(members[0].yt, "AshaChannel");
});

test("merges connected identities when a later payment matches both handles", () => {
  const members = groupVerifiedPayments([
    payment({ insta: "first_user", yt: "", amt: 100, t: 1 }),
    payment({ insta: "second_user", yt: "secondchannel", amt: 200, t: 2 }),
    payment({ insta: "first_user", yt: "secondchannel", amt: 50, t: 3 })
  ]);

  assert.equal(members.length, 1);
  assert.equal(members[0].amt, 350);
  assert.equal(members[0].payments.length, 3);
  assert.equal(members[0].insta, "first_user");
  assert.equal(members[0].yt, "secondchannel");
});

test("does not merge different users or unverified demo payments", () => {
  const members = groupVerifiedPayments([
    payment({ insta: "shared_name_user", amt: 100, t: 1 }),
    payment({ insta: "other_user", amt: 500, t: 2 }),
    payment({ insta: "shared_name_user", amt: 10000, t: 3, verified: false })
  ]);

  assert.equal(members.length, 2);
  assert.deepEqual(members.map(member => member.amt), [100, 500]);
});

test("keeps an uploaded photo when linked identities are merged", () => {
  const members = groupVerifiedPayments([
    payment({ insta: "first_user", yt: "", amt: 100, t: 1 }),
    payment({ insta: "second_user", yt: "secondchannel", amt: 200, t: 2 }),
    payment({
      insta: "first_user",
      yt: "secondchannel",
      amt: 50,
      t: 3,
      profilePhotoUrl: "/api/profile-photo?platform=instagram&handle=first_user&v=1"
    })
  ]);

  assert.equal(members.length, 1);
  assert.equal(members[0].profilePhotoUrl, "/api/profile-photo?platform=instagram&handle=first_user&v=1");
});
