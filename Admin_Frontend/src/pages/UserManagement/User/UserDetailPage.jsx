import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Loader2,
  MoreVertical,
  ChevronRight,
  Trash2
} from 'lucide-react';
import { getUserDetails, getUsers, deleteUser } from '../../../services/adminApi';
import { useAdmin } from '../../../context/AdminContext';
import AdminHeaderActions from '../../../components/AdminHeaderActions';
import AlertModal from '../../../components/AlertModal';
import CroppedImage from '../../../components/profile/CroppedImage';

// Import Tab Components
import OverviewTab from './Overview/OverviewTab';
import ProfileDetailsTab from './ProfileDetails/ProfileDetailsTab';
import FlipbooksTab from './Flipbooks/FlipbooksTab';
import ThreeDRequestsTab from './3DRequests/ThreeDRequestsTab';
import SubscriptionsTab from './Subscriptions/SubscriptionsTab';
import PaymentsTab from './Payments/PaymentsTab';
import ActivityTab from './Activity/ActivityTab';

export default function UserDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useAdmin();

  const [activeTab, setActiveTab] = useState('Overview');
  const [selectedFlipbookId, setSelectedFlipbookId] = useState(null);
  const [userData, setUserData] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [flipbooks, setFlipbooks] = useState([]);
  const [loginLogs, setLoginLogs] = useState([]);
  const [subscriptionData, setSubscriptionData] = useState(null);
  const [transactionsData, setTransactionsData] = useState([]);
  const [subscriptionEvents, setSubscriptionEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDeleteUser = async () => {
    try {
      setDeleting(true);
      const targetId = userData?._id || userData?.userID || id;
      await deleteUser(targetId);
      showToast('User deleted successfully', 'success');
      navigate('/users');
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to delete user', 'error');
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const fetchUser = async () => {
    try {
      setLoading(true);
      // Try fetching user details by ID
      const res = await getUserDetails(id);
      if (res?.user) {
        setUserData(res.user);
        setProfileData(res.profile || null);
        setFlipbooks(res.flipbooks || []);
        setLoginLogs(res.loginLogs || []);
        setSubscriptionData(res.subscription || null);
        setTransactionsData(res.transactions || []);
        setSubscriptionEvents(res.subscriptionEvents || []);
      } else {
        // If not found by mongo ID, query user list by string ID
        const listRes = await getUsers({ search: id });
        if (listRes?.users?.length > 0) {
          const found = listRes.users[0];
          setUserData(found);
          setProfileData(found.profile || null);
        }
      }
    } catch (err) {
      // Fallback: search by query
      try {
        const listRes = await getUsers({ search: id });
        if (listRes?.users?.length > 0) {
          const found = listRes.users[0];
          setUserData(found);
          setProfileData(found.profile || null);
        } else {
          showToast(err.message || 'Failed to load user', 'error');
        }
      } catch (_) {
        showToast('Failed to load user details', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUser();
  }, [id]);

  const tabs = [
    { name: 'Overview', label: 'Over View' },
    { name: 'ProfileDetails', label: 'Profile Details' },
    { name: 'Flipbooks', label: 'Flipbooks' },
    { name: '3DRequests', label: '3D Requests' },
    { name: 'Subscriptions', label: 'Subscriptions' },
    { name: 'Payments', label: 'Payments' },
    { name: 'Activity', label: 'Activity' }
  ];

  const displayName = userData?.displayName || userData?.username || userData?.name || '—';
  const name = userData?.name || '—';
  const email = userData?.emailId || userData?.email || '—';
  const userIdDisplay = userData?.userID || id || '—';
  const accType = userData?.accountType || 'Individual';
  const joinDate = userData?.createdAt
    ? new Date(userData.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
    : '—';
  const plan = userData?.plan || 'Free';
  const status = userData?.status || 'Active';

  // Resolve user picture URL
  const rawPicture = userData?.picture || userData?.avatar || userData?.profilePic || profileData?.picture || null;
  // Non-destructive avatar crop — taken from the same record as the picture
  const pictureCrop = (profileData?.picture && rawPicture === profileData.picture)
    ? (profileData?.pictureCrop || null)
    : (userData?.pictureCrop || null);
  const avatarSrc = rawPicture && rawPicture !== 'color_only' && rawPicture !== 'null'
    ? (rawPicture.startsWith('http://') || rawPicture.startsWith('https://') || rawPicture.startsWith('blob:') || rawPicture.startsWith('data:')
      ? rawPicture
      : (rawPicture.startsWith('/uploads') ? rawPicture.replace(/^\/?uploads\//, '/storage/') : (rawPicture.startsWith('/storage') || rawPicture.startsWith('storage/') ? (rawPicture.startsWith('/') ? rawPicture : `/${rawPicture}`) : `/storage/${rawPicture}`)))
    : null;

  // Initial letter for fallback avatar (like main app)
  const initialLetter = (name || displayName || email || 'U').trim().charAt(0).toUpperCase();

  const getAvatarColor = (identifier, customColor) => {
    if (customColor && customColor !== '#E8D4C8' && customColor !== '#ffffff' && customColor !== 'transparent') {
      return customColor;
    }
    const defaultColors = ['#4c5add', '#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0891b2', '#8a4419', '#597810'];
    if (!identifier) return defaultColors[0];
    let hash = 0;
    for (let i = 0; i < identifier.length; i++) {
      hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
    }
    return defaultColors[Math.abs(hash) % defaultColors.length];
  };

  const avatarBgColor = getAvatarColor(name || email || userIdDisplay, userData?.avatarBgColor || profileData?.avatarBgColor);

  return (
    <div className="space-y-[1.1vw] max-w-[98%] mx-auto pb-[2.5vw] font-sans text-slate-800 antialiased">
      {/* Top Back Navigation Bar & Right Profile Actions */}
      <div className="flex items-center justify-between pt-[0.2vw]">
        <div className="flex items-center gap-[0.65vw]">
          <button
            onClick={() => navigate('/users')}
            className="inline-flex items-center gap-[0.4vw] text-[0.76vw] font-medium text-slate-700 hover:text-slate-950 bg-white border border-slate-300 px-[0.75vw] py-[0.38vw] rounded-[0.45vw] shadow-xs transition cursor-pointer"
          >
            <ArrowLeft size="0.85vw" className="text-slate-600" />
            <span>Back to User Management</span>
          </button>

          <span className="text-slate-300 text-[0.76vw]">|</span>

          <span className="text-[0.76vw] font-medium text-slate-600">
            {userIdDisplay} - {name}
          </span>
        </div>

        <AdminHeaderActions />
      </div>

      {loading ? (
        <div className="py-[6vw] text-center bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          <Loader2 className="animate-spin text-[#F05338] mx-auto mb-[0.6vw]" size="2vw" />
          <p className="text-[0.76vw] font-medium text-slate-600">Loading user profile details...</p>
        </div>
      ) : (
        <>
          {/* Header Wrapper: Profile Card + Navigation Tabs */}
          <div className="space-y-[0.9vw]">
            {/* User Header Profile Card */}
            <div className="bg-white rounded-[0.75vw] border border-slate-200/90 px-[1.3vw] py-[1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between">
              <div className="flex items-center gap-[1.2vw]">
                {/* Profile Avatar */}
                <div
                  className="w-[3.6vw] h-[3.6vw] rounded-full flex items-center justify-center shrink-0 overflow-hidden shadow-xs"
                  style={{ backgroundColor: avatarSrc ? 'transparent' : avatarBgColor }}
                >
                  {avatarSrc ? (
                    <div data-avatar-box className="w-full h-full">
                      <CroppedImage
                        src={avatarSrc}
                        crop={pictureCrop}
                        alt={name}
                        onError={(e) => {
                          // Hide the image box and reveal the initial-letter fallback
                          const box = e.currentTarget.closest('[data-avatar-box]');
                          if (box) {
                            box.style.display = 'none';
                            if (box.nextElementSibling) box.nextElementSibling.style.display = 'flex';
                          }
                        }}
                      />
                    </div>
                  ) : null}
                  <div
                    className={`w-full h-full flex items-center justify-center text-white ${avatarSrc ? 'hidden' : 'flex'}`}
                    style={{ backgroundColor: avatarBgColor }}
                  >
                    <span className="text-white text-[1.45vw] font-semibold select-none">
                      {initialLetter}
                    </span>
                  </div>
                </div>

                {/* User Identity Details */}
                <div className="space-y-[0.2vw] text-[0.78vw]">
                  <div className="flex items-center gap-[0.4vw]">
                    <span className="text-slate-400 font-medium">User ID :</span>
                    <span className="font-semibold text-[#F05338]">{userIdDisplay}</span>
                  </div>
                  <div className="flex items-center gap-[0.4vw]">
                    <span className="text-slate-400 font-medium">User Name :</span>
                    <span className="font-semibold text-slate-900">{displayName}</span>
                  </div>
                  <div className="flex items-center gap-[0.4vw]">
                    <span className="text-slate-400 font-medium">Display Name :</span>
                    <span className="font-semibold text-slate-900">{name}</span>
                  </div>
                  <div className="flex items-center gap-[0.4vw]">
                    <span className="text-slate-400 font-medium">Email Address :</span>
                    <span className="font-medium text-slate-700">{email}</span>
                  </div>
                </div>
              </div>

              {/* Quick Meta Stats / Status on Right */}
              <div className="flex items-center gap-[2vw]">
                <div className="text-left">
                  <span className="text-[0.7vw] text-slate-400 block font-medium">Acc Type</span>
                  <span className="text-[0.8vw] font-semibold text-slate-900">{accType}</span>
                </div>

                <div className="h-[2vw] w-[1px] bg-slate-200" />

                <div className="text-left">
                  <span className="text-[0.7vw] text-slate-400 block font-medium">Join Date</span>
                  <span className="text-[0.8vw] font-semibold text-slate-900">{joinDate}</span>
                </div>

                <div className="h-[2vw] w-[1px] bg-slate-200" />

                <div className="text-left">
                  <span className="text-[0.7vw] text-slate-400 block font-medium">Plan</span>
                  <span className="text-[0.8vw] font-semibold text-slate-900">{plan}</span>
                </div>

                <div className="h-[2vw] w-[1px] bg-slate-200" />

                <div className="text-left">
                  <span className="text-[0.7vw] text-slate-400 block font-medium">Status</span>
                  <span
                    className={`inline-block mt-[0.1vw] px-[0.65vw] py-[0.12vw] rounded-full text-[0.72vw] font-medium ${
                      status.toLowerCase() === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                        : 'bg-amber-50 text-amber-700 border border-amber-200/70'
                    }`}
                  >
                    {status}
                  </span>
                </div>

                {/* Three dots action dropdown */}
                <div className="relative ml-[0.3vw]">
                  <button
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="text-slate-400 hover:text-slate-700 p-[0.35vw] rounded-[0.45vw] hover:bg-slate-100 transition cursor-pointer"
                  >
                    <MoreVertical size="1.05vw" />
                  </button>

                  {menuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setMenuOpen(false)}
                      />
                      <div className="absolute right-0 mt-[0.3vw] w-[10vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.3vw] px-[0.25vw] z-50 text-[0.76vw]">
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            setShowDeleteModal(true);
                          }}
                          className="w-full text-left px-[0.75vw] py-[0.42vw] text-red-600 hover:bg-red-50 rounded-[0.4vw] flex items-center gap-[0.4vw] transition font-medium cursor-pointer"
                        >
                          <Trash2 size="0.85vw" />
                          <span>Delete User</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Navigation Tabs (matching UserManagementPage filter bar style) */}
            <div className="flex items-center">
              <div className="inline-flex items-center bg-slate-100 rounded-[0.55vw] p-[0.22vw] border border-slate-200/70">
                {tabs.map((tab) => {
                  const isSelected = activeTab === tab.name;

                  if (tab.name === 'Flipbooks' && isSelected && selectedFlipbookId) {
                    return (
                      <div
                        key={tab.name}
                        className="inline-flex items-center gap-[0.35vw] px-[0.7vw] py-[0.2vw] text-[0.76vw] font-medium text-slate-600"
                      >
                        <button
                          onClick={() => setSelectedFlipbookId(null)}
                          className="hover:text-slate-900 transition cursor-pointer"
                        >
                          Flipbooks
                        </button>
                        <ChevronRight size="0.75vw" className="text-[#F05338] stroke-[2.5]" />
                        <span className="bg-[#F05338] text-white px-[0.65vw] py-[0.18vw] rounded-[0.4vw] text-[0.72vw] font-medium shadow-xs">
                          {selectedFlipbookId}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={tab.name}
                      onClick={() => {
                        setActiveTab(tab.name);
                        if (tab.name !== 'Flipbooks') {
                          setSelectedFlipbookId(null);
                        }
                      }}
                      className={`px-[1.05vw] py-[0.38vw] rounded-[0.45vw] text-[0.76vw] font-medium transition duration-150 cursor-pointer ${
                        isSelected
                          ? 'bg-[#F05338] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tab Content Display */}
          <div className="mt-[0.4vw]">
            {activeTab === 'Overview' && (
              <OverviewTab
                user={userData}
                profile={profileData}
                flipbooks={flipbooks}
                loginLogs={loginLogs}
                onSelectTab={setActiveTab}
              />
            )}
            {activeTab === 'ProfileDetails' && (
              <ProfileDetailsTab user={userData} profile={profileData} />
            )}
            {activeTab === 'Flipbooks' && (
              <FlipbooksTab
                flipbooks={flipbooks}
                user={userData}
                selectedBookId={selectedFlipbookId}
                setSelectedBookId={setSelectedFlipbookId}
              />
            )}
            {activeTab === '3DRequests' && (
              <ThreeDRequestsTab user={userData} />
            )}
            {activeTab === 'Subscriptions' && (
              <SubscriptionsTab
                user={userData}
                subscription={subscriptionData}
                transactions={transactionsData}
                subscriptionEvents={subscriptionEvents}
                onSubscriptionUpdated={fetchUser}
              />
            )}
            {activeTab === 'Payments' && (
              <PaymentsTab
                user={userData}
                transactions={transactionsData}
                onTransactionUpdated={fetchUser}
              />
            )}
            {activeTab === 'Activity' && (
              <ActivityTab user={userData} loginLogs={loginLogs} />
            )}
          </div>

          {/* Delete User Confirmation Modal */}
          <AlertModal
            isOpen={showDeleteModal}
            onClose={() => !deleting && setShowDeleteModal(false)}
            onConfirm={handleDeleteUser}
            type="danger"
            title="Delete User Account?"
            message={`Are you sure you want to delete ${name} (${userIdDisplay})? This action will permanently remove their account, profile data, and associated records.`}
            showCancel
            confirmText="Delete"
            cancelText="Cancel"
            isLoading={deleting}
          />
        </>
      )}
    </div>
  );
}
