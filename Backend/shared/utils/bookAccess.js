// Only accept identifiers from authenticated middleware, never request parameters.
function ownedBook(req, filter) {
  const user = req.user || {};
  const ids = [];
  const hex = /^[a-f0-9]{24}$/i;
  const objectId = [user.userObjectID, user._id, user.id, user.userId].find(id => id && hex.test(String(id)));
  const customer = user.userID || user.userId;
  if (objectId) ids.push({ userObjectID: String(objectId) });
  if (typeof customer === 'string' && customer.trim() && !hex.test(customer)) ids.push({ userID: customer.trim() });
  if (!ids.length || Object.values(filter).some(value => typeof value !== 'string' || !value.trim())) return { _id: null };
  return { $and: [{ $or: ids }, filter.v_id ? { $or: [{ v_id: filter.v_id }, { book_v_id: filter.v_id }] } : filter] };
}

module.exports = { ownedBook };
