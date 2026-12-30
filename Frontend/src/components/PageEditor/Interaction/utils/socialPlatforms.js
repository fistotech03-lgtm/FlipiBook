export const SOCIAL_PLATFORMS = {
  youtube: {
    name: "YouTube",
    inputLabel: "Enter your YouTube Link",
    placeholder: "https://www.youtube.com/watch?v=... or @channel",
    icon: "ri:youtube-fill",
    iconColor: "text-[#FF0000]",
    regex:
      /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com(\/[^\s]*)?|youtu\.be\/[^\s]+)$/i,
    errorMessage: "Please enter a valid YouTube link *",
    successMessage: "YouTube Link Linked",
  },
  instagram: {
    name: "Instagram",
    inputLabel: "Enter your Instagram Link",
    placeholder: "https://www.instagram.com/username",
    icon: "ri:instagram-line",
    iconColor: "text-[#E1306C]",
    regex: /^(https?:\/\/)?((www)\.)?(instagram\.com|instagr\.am)(\/[^\s]*)?$/i,
    errorMessage: "Please enter a valid Instagram link *",
    successMessage: "Instagram Link Linked",
  },
  x: {
    name: "X (Twitter)",
    inputLabel: "Enter your X (Twitter) Link",
    placeholder: "https://x.com/username",
    icon: "ri:twitter-x-fill",
    iconColor: "text-black",
    regex: /^(https?:\/\/)?((www|mobile)\.)?(x\.com|twitter\.com)(\/[^\s]*)?$/i,
    errorMessage: "Please enter a valid X (Twitter) link *",
    successMessage: "X Link Linked",
  },
  facebook: {
    name: "Facebook",
    inputLabel: "Enter your Facebook Link",
    placeholder: "https://www.facebook.com/username",
    icon: "ri:facebook-fill",
    iconColor: "text-[#1877F2]",
    regex:
      /^(https?:\/\/)?((www|m|web)\.)?(facebook\.com|fb\.com|fb\.me|fb\.watch)(\/[^\s]*)?$/i,
    errorMessage: "Please enter a valid Facebook link *",
    successMessage: "Facebook Link Linked",
  },
  linkedin: {
    name: "LinkedIn",
    inputLabel: "Enter your LinkedIn Link",
    placeholder: "https://www.linkedin.com/in/username",
    icon: "ri:linkedin-fill",
    iconColor: "text-[#0A66C2]",
    regex:
      /^(https?:\/\/)?((www|mobile)\.)?(linkedin\.com|lnkd\.in)(\/[^\s]*)?$/i,
    errorMessage: "Please enter a valid LinkedIn link *",
    successMessage: "LinkedIn Link Linked",
  },
};

// Layer or action names that stand for a platform: "YouTube", "Facebook 2", "X (Twitter)".
// The whole name must match: "Text 1" or "Facebook offer" is not a social link.
const PLATFORM_NAMES = {
  youtube: "youtube",
  instagram: "instagram",
  x: "x",
  twitter: "x",
  "x (twitter)": "x",
  facebook: "facebook",
  linkedin: "linkedin",
};

export const getSocialPlatform = (item, currentVal = "") => {
  const presetId = (item?.presetId || "").trim().toLowerCase();
  const name = String(item?.name || item?.label || "")
    .trim()
    .toLowerCase()
    .replace(/\s+\d+$/, "");
  const link = (currentVal || "").trim();

  const platformKey =
    PLATFORM_NAMES[presetId] ||
    PLATFORM_NAMES[name] ||
    // By the address itself, so netflix.com is not taken for x.com
    Object.keys(SOCIAL_PLATFORMS).find((key) => SOCIAL_PLATFORMS[key].regex.test(link));
  if (platformKey) return { platformKey, ...SOCIAL_PLATFORMS[platformKey] };

  return {
    platformKey: "generic",
    name: "Open Link",
    inputLabel: "Enter your link",
    placeholder: "https://maps.app.go...",
    icon: "ph:globe",
    iconColor: "text-gray-500",
    // Also allows a port, ?query or #part straight after the domain, and non-English domains
    regex:
      /^(https?:\/\/)?([a-z0-9\u00a1-\uffff]([a-z0-9\u00a1-\uffff-]{0,61}[a-z0-9\u00a1-\uffff])?\.)+[a-z\u00a1-\uffff][a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff](:\d{1,5})?([/?#]\S*)?$/i,
    errorMessage: "Please enter a valid link *",
    successMessage: "Link Linked",
  };
};
