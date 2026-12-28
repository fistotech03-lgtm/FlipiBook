const sections = ['FlipbookInfo', 'Branding', 'Background', 'MenuBar', 'Layouts', 'BookAppearance',
  'leadForm', 'otherSetup', 'coverPicture', 'v_id', 'flipbookName'];
const privateFields = /^(?:password|passwordHash|accessKey|otp|inviteOnly|leadNotification|userEmail|emailId|userID|userObjectID|profileSettings|token|secret|primaryRecipient|additionalRecipients|visibility|share)$/i;

function publicFields(input) {
  if (Array.isArray(input)) return input.map(publicFields);
  if (!input || typeof input !== 'object' || input instanceof Date || input._bsontype === 'ObjectId') return input;
  return Object.fromEntries(Object.entries(input).filter(([k]) => !privateFields.test(k))
    .map(([k, value]) => [k, publicFields(value)]));
}

function viewerSettings(doc, visibility) {
  const settings = doc?.toObject?.() || doc || {};
  const vis = visibility || settings.Visibility || {};
  const output = publicFields(Object.fromEntries(sections.filter(k => k in settings).map(k => [k, settings[k]])));
  output.Visibility = { access: vis.access || vis.type || 'public', shareId: vis.shareId,
    hasPassword: Boolean(vis.password || vis.accessKey || vis.hasPassword) };
  return output;
}

function editorSettings(doc) {
  if (!doc) return doc;
  const settings = doc.toObject?.() || { ...doc };
  const { password, accessKey, otp, ...rest } = settings.Visibility || {};
  return { ...settings, Visibility: { ...rest, hasPassword: Boolean(password || accessKey || rest.hasPassword) } };
}
module.exports = { viewerSettings, editorSettings, publicFields };
