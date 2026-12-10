import React from 'react';

const AddressDetailsForm = ({ address, onChange }) => {
  const updateField = (field) => (e) => {
    onChange((prev) => ({ ...prev, [field]: e.target.value }));
  };

  return (
    <div className="space-y-2.5">
      <label className="block text-sm font-semibold text-gray-800">
        Address Details
      </label>

      <div className="rounded-lg border border-gray-200 px-3.5 py-2">
        <span className="block text-[11px] text-gray-400">Country or Region</span>
        <input
          type="text"
          value={address.country}
          onChange={updateField('country')}
          className="w-full text-sm text-gray-800 focus:outline-none bg-transparent"
        />
      </div>

      <div className="rounded-lg border border-gray-200 px-3.5 py-2">
        <span className="block text-[11px] text-gray-400">Address line 1</span>
        <input
          type="text"
          value={address.addressLine1}
          onChange={updateField('addressLine1')}
          placeholder="Street address, building"
          className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
        />
      </div>

      <div className="rounded-lg border border-gray-200 px-3.5 py-2">
        <span className="block text-[11px] text-gray-400">Address line 2</span>
        <input
          type="text"
          value={address.addressLine2}
          onChange={updateField('addressLine2')}
          placeholder="Area, locality (optional)"
          className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
        />
      </div>

      <div className="rounded-lg border border-gray-200 px-3.5 py-2">
        <span className="block text-[11px] text-gray-400">City</span>
        <input
          type="text"
          value={address.city}
          onChange={updateField('city')}
          placeholder="City"
          className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-gray-200 px-3.5 py-2">
          <span className="block text-[11px] text-gray-400">Pin</span>
          <input
            type="text"
            value={address.pinCode}
            onChange={updateField('pinCode')}
            placeholder="PIN / Postal code"
            className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
          />
        </div>
        <div className="rounded-lg border border-gray-200 px-3.5 py-2">
          <span className="block text-[11px] text-gray-400">State</span>
          <input
            type="text"
            value={address.stateName}
            onChange={updateField('stateName')}
            placeholder="State"
            className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
          />
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 px-3.5 py-2">
        <span className="block text-[11px] text-gray-400">Business Name</span>
        <input
          type="text"
          value={address.businessName}
          onChange={updateField('businessName')}
          placeholder="Company or Individual"
          className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-gray-200 px-3.5 py-2">
          <span className="block text-[11px] text-gray-400">Tax ID Type</span>
          <input
            type="text"
            value={address.taxIdType}
            onChange={updateField('taxIdType')}
            className="w-full text-sm text-gray-800 focus:outline-none bg-transparent"
          />
        </div>
        <div className="rounded-lg border border-gray-200 px-3.5 py-2">
          <span className="block text-[11px] text-gray-400">Tax ID</span>
          <input
            type="text"
            value={address.taxId}
            onChange={updateField('taxId')}
            placeholder="Optional GSTIN"
            className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
          />
        </div>
      </div>
    </div>
  );
};

export default AddressDetailsForm;
