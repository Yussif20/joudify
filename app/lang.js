/* App language: English (the texts in the code) or Arabic (the table below).
   Loaded first. A.t(text) returns the Arabic for a text, or the text itself. The key is the
   English text without the spaces and " · " separators at its ends, so 'Press ' and ' Press '
   share one entry. Texts are wrapped in T(...) in the other files; module-level tables are
   translated once at load, which is why changing the language reloads the page.
   Arabic also turns the page right-to-left (body.rtl); see the end of style.css. */
(function () {
  'use strict';
  var A = window.IPTV = window.IPTV || {};
  var saved = null, AR;
  try { saved = window.localStorage.getItem('iptv.lang'); } catch (e) {}
  /* no choice saved yet: follow the device, except in the tests */
  if (saved !== 'ar' && saved !== 'en') saved = /[?&]test=1/.test(location.search) ? 'en' : (/^ar\b/i.test(navigator.language || '') ? 'ar' : 'en');
  A.lang = saved;
  A.rtl = saved === 'ar';
  /* quiet: from the sign-in screen, where there is no Settings to come back to */
  A.setLang = function (l, quiet) {
    try { window.localStorage.setItem('iptv.lang', l === 'ar' ? 'ar' : 'en'); } catch (e) {}
    try { if (!quiet) window.sessionStorage.setItem('iptv.langSwitch', '1'); } catch (e2) {}
    location.reload();
  };
  /* true once, right after a language change: start-up then skips auto-play and opens Settings */
  A.langSwitched = (function () {
    var v = null;
    try { v = window.sessionStorage.getItem('iptv.langSwitch'); window.sessionStorage.removeItem('iptv.langSwitch'); } catch (e) {}
    return v === '1';
  })();

  AR = {
    /* sections */
    'Live TV': 'البث المباشر', 'Movies': 'الأفلام', 'Series': 'المسلسلات', 'Favorites': 'المفضلة', 'Search': 'بحث',
    'Downloads': 'التنزيلات', 'Settings': 'الإعدادات', 'My shows': 'برامجي', 'Continue watching': 'متابعة المشاهدة',
    'Switch profile': 'تبديل الملف الشخصي', 'Me': 'أنا',
    'Could not save: storage on this device is full': 'تعذر الحفظ: مساحة التخزين على هذا الجهاز ممتلئة',
    /* server */
    'Server replied': 'رد الخادم:', 'Unexpected reply from server': 'رد غير متوقع من الخادم', 'Cannot reach the server': 'تعذر الوصول إلى الخادم',
    'Server took too long to reply': 'تأخر الخادم كثيراً في الرد', 'This address is not an M3U playlist': 'هذا العنوان ليس قائمة M3U',
    'This playlist came from a file. Add the file again to update it.': 'هذه القائمة مأخوذة من ملف. أضف الملف من جديد لتحديثها.',
    'Not logged in': 'لم يتم تسجيل الدخول', 'Could not open the trailer': 'تعذر فتح الإعلان',
    /* lists */
    'Live': 'مباشر', 'Movie': 'فيلم', 'Episode': 'حلقة', 'All': 'الكل', 'All favorites': 'كل المفضلة', 'Recently watched': 'شوهد مؤخراً',
    'Seasons': 'المواسم', 'Search in': 'ابحث في', 'Show': 'عرض', 'Categories': 'التصنيفات', 'All seasons': 'كل المواسم', 'Season': 'الموسم',
    /* settings */
    'Language': 'اللغة', 'My profile (name, PIN)': 'ملفي الشخصي (الاسم، الرمز)', 'Other settings are managed by': 'باقي الإعدادات يديرها',
    'Open the last channel when the app starts': 'فتح آخر قناة عند تشغيل التطبيق', 'On': 'مفعّل', 'Off': 'متوقف',
    'Continue the movie or episode that was playing when the app closed': 'متابعة الفيلم أو الحلقة التي كانت تعمل عند إغلاق التطبيق',
    'Movies and series view': 'طريقة عرض الأفلام والمسلسلات', 'Posters': 'ملصقات', 'List': 'قائمة', 'Animations': 'الحركات',
    'Show hidden categories (to un-hide them)': 'إظهار التصنيفات المخفية (لإعادتها)', 'Posters per row': 'عدد الملصقات في الصف',
    'Text size': 'حجم الخط', 'Normal': 'عادي', 'Large': 'كبير', 'Extra large': 'كبير جداً', 'Live stream format': 'صيغة البث المباشر',
    'Reload channel lists from the server': 'إعادة تحميل قوائم القنوات من الخادم', 'Accounts and playlists': 'الحسابات والقوائم',
    'Profiles (roles, PINs, kid profile, screen time)': 'الملفات الشخصية (الأدوار، الرموز، ملف الأطفال، وقت المشاهدة)',
    'saved': 'محفوظ', 'Lists will reload when you open each section': 'سيعاد تحميل القوائم عند فتح كل قسم',
    /* details */
    'Resume from': 'متابعة من', 'Play from the start': 'تشغيل من البداية', 'Play': 'تشغيل', 'Trailer': 'الإعلان',
    'Remove from favorites': 'إزالة من المفضلة', 'Add to favorites': 'إضافة إلى المفضلة', 'Active': 'نشط', 'Playlist': 'قائمة تشغيل',
    'Add another account or playlist': 'إضافة حساب أو قائمة أخرى', 'Remove the active one from this device (log out)': 'حذف الحساب النشط من هذا الجهاز (تسجيل الخروج)',
    '<span class="badge">hidden</span>': '<span class="badge">مخفي</span>',
    '" data-kid="1" title="Kid profile: whole category">&#9786;</span>': '" data-kid="1" title="ملف الأطفال: التصنيف كله">&#9786;</span>',
    '" data-fav="1" title="Favorite">&#9733;</span>': '" data-fav="1" title="مفضلة">&#9733;</span>',
    '" data-kid="1" title="Kid profile">&#9786;</span>': '" data-kid="1" title="ملف الأطفال">&#9786;</span>',
    'Loading details...': 'جارٍ تحميل التفاصيل...', 'Director:': 'الإخراج:', 'Cast:': 'التمثيل:',
    'Loading episodes...': 'جارٍ تحميل الحلقات...', 'No episodes found': 'لا توجد حلقات',
    'Nothing here yet. A parent can add shows from their own profile.': 'لا يوجد شيء هنا بعد. يستطيع أحد الوالدين إضافة برامج من ملفه الشخصي.',
    'Nothing watched yet.': 'لم تشاهد شيئاً بعد.', 'No downloads yet. Use Download on a movie or an episode.': 'لا توجد تنزيلات بعد. استخدم «تنزيل» على فيلم أو حلقة.',
    'Loading...': 'جارٍ التحميل...', 'Nothing in this category': 'لا شيء في هذا التصنيف',
    'Could not load. Open Settings > Reload channel lists.': 'تعذر التحميل. افتح الإعدادات > إعادة تحميل قوائم القنوات.',
    'No favorites yet.': 'لا توجد مفضلة بعد.', 'Type at least 2 letters to search': 'اكتب حرفين على الأقل للبحث',
    'Loading lists...': 'جارٍ تحميل القوائم...', 'No results': 'لا توجد نتائج',
    /* hints */
    '<span class="k-y">&#9632; Yellow</span>': '<span class="k-y">&#9632; الأصفر</span>', '<span class="k-b">&#9632; Blue</span>': '<span class="k-b">&#9632; الأزرق</span>',
    '<span class="k-g">&#9632; Green</span>': '<span class="k-g">&#9632; الأخضر</span>', '<span class="k-r">&#9632; Red</span>': '<span class="k-r">&#9632; الأحمر</span>',
    'kid profile': 'ملف الأطفال', 'Time left today: <b>': 'الوقت المتبقي اليوم: <b>', 'min</b>': 'د</b>',
    'select  ·  <b>Left / Right</b> choose': 'اختيار  ·  <b>يمين / يسار</b> تنقّل', 'switch / select': 'تبديل / اختيار', 'open season': 'فتح الموسم',
    'open': 'فتح', 'play': 'تشغيل', 'hide / un-hide category': 'إخفاء / إظهار التصنيف', 'watch': 'مشاهدة', 'or right-click': 'أو النقر بالزر الأيمن',
    'favorite': 'مفضلة', 'trailer': 'الإعلان', 'page': 'صفحة', '<b>0-9</b> channel number': '<b>0-9</b> رقم القناة', '</b> download': '</b> تنزيل',
    'type with the keyboard  ·  <b>Down</b> filters and results': 'اكتب بلوحة المفاتيح  ·  <b>أسفل</b> للتصفية والنتائج',
    '<b>Left / Right</b> switch section  ·  <b>Down</b> enter': '<b>يمين / يسار</b> تبديل القسم  ·  <b>أسفل</b> دخول',
    'twice to exit': 'مرتين للخروج', '</b> lock': '</b> قفل', 'select': 'اختيار',
    '<span class="dimtxt">No programme information</span>': '<span class="dimtxt">لا توجد معلومات عن البرنامج</span>',
    '<b>Now</b>': '<b>الآن</b>', '<span class="sep"></span><b>Next</b>': '<span class="sep"></span><b>التالي</b>', '<b>Next</b>': '<b>التالي</b>',
    'In favorites': 'في المفضلة', 'Add series to favorites': 'إضافة المسلسل إلى المفضلة',
    '<span class="sfav" data-trailer="1">&#9654; Trailer</span>': '<span class="sfav" data-trailer="1">&#9654; الإعلان</span>',
    /* player */
    'Fit': 'ملائم', 'Fill': 'ملء', 'Stretch': 'تمديد', 'Buffering...': 'جارٍ التحميل المؤقت...', 'Direct': 'مباشر',
    '<b>Picture</b>': '<b>الصورة</b>', '<b>Player</b>': '<b>المشغّل</b>', '<b>Buffer</b>': '<b>المخزن المؤقت</b>', 's ahead': 'ث مقدماً',
    '(refilling to': '(إعادة التعبئة حتى', '<b>Speed</b>': '<b>السرعة</b>', '<b>Stalls</b>': '<b>التوقفات</b>', '<b>Dropped frames</b>': '<b>الإطارات المفقودة</b>',
    'Press': 'اضغط', 'to play': 'للتشغيل', '&#8249; Back': '&#8250; رجوع', 'Previous': 'السابق', 'Pause': 'إيقاف مؤقت', 'Next': 'التالي',
    'Unmute': 'تشغيل الصوت', 'Mute': 'كتم', 'Favorite': 'مفضلة', 'Audio': 'الصوت', 'Subtitles': 'الترجمة', 'Picture:': 'الصورة:',
    'Full screen': 'ملء الشاشة', 'Lock': 'قفل', 'Up / Down  change channel': 'أعلى / أسفل  تغيير القناة',
    'play / pause   ·   Left / Right  30 sec': 'تشغيل / إيقاف   ·   يمين / يسار  30 ثانية', 'my shows': 'برامجي',
    'Up / Down': 'أعلى / أسفل', 'Up / Down or CH +/-': 'أعلى / أسفل أو CH +/-', 'change channel': 'تغيير القناة', '0-9  channel number': '0-9  رقم القناة',
    'Space  pause': 'Space  إيقاف مؤقت', '/ Space': '/ Space', 'play / pause': 'تشغيل / إيقاف', 'Left / Right  30 sec': 'يمين / يسار  30 ثانية',
    'Yellow': 'الأصفر', 'Red': 'الأحمر', 'Green': 'الأخضر', 'audio': 'الصوت', 'subtitles': 'الترجمة', 'list': 'القائمة', 'open in': 'فتح في',
    'F1  all keys': 'F1  كل المفاتيح', 'Paused': 'متوقف مؤقتاً', 'Opened in': 'فُتح في', 'was not found on this device': 'غير موجود على هذا الجهاز',
    'Track': 'المسار', 'Subtitle': 'ترجمة', 'This stream has no other audio tracks': 'لا توجد مسارات صوت أخرى لهذا البث',
    'This stream has no subtitles': 'لا توجد ترجمة لهذا البث', 'Reconnecting...': 'جارٍ إعادة الاتصال...',
    'This channel is not working right now. Press': 'هذه القناة لا تعمل الآن. اضغط', 'to try again.': 'للمحاولة من جديد.',
    'Resumed from': 'تمت المتابعة من', 'to go back to live': 'للعودة إلى البث المباشر', 'Mbit/s': 'ميغابت/ث', 'kbit/s': 'كيلوبت/ث',
    /* actions */
    'Could not find this series in the list': 'تعذر العثور على هذا المسلسل في القائمة', 'Series removed from favorites': 'أزيل المسلسل من المفضلة',
    'Removed from favorites': 'أزيل من المفضلة', 'Series added to favorites': 'أضيف المسلسل إلى المفضلة', 'Added to favorites': 'أضيف إلى المفضلة',
    'Category is visible again': 'عاد التصنيف للظهور', 'Category hidden': 'تم إخفاء التصنيف',
    'Category hidden. Un-hide it from Settings.': 'تم إخفاء التصنيف. يمكنك إعادته من الإعدادات.',
    'The channel list is still loading': 'ما زالت قائمة القنوات قيد التحميل', 'No channel': 'لا توجد قناة برقم', 'again to exit': 'مرة أخرى للخروج',
    'Unlocked': 'تم فتح القفل', '<div id="helpBox"><h1>Keys</h1><div class="hcol">': '<div id="helpBox"><h1>المفاتيح</h1><div class="hcol">',
    '</div><div class="hnote">Press any key or click to close</div></div>': '</div><div class="hnote">اضغط أي مفتاح أو انقر للإغلاق</div></div>',
    /* profiles */
    'Category removed from': 'أزيل التصنيف من ملف', "'s profile": '', 'Whole category added to': 'أضيف التصنيف كله إلى ملف',
    'Removed from': 'أزيل من ملف', 'Added to': 'أضيف إلى ملف', 'Create a kid profile first: Settings > Profiles': 'أنشئ ملفاً للأطفال أولاً: الإعدادات > الملفات الشخصية',
    'Open the series from the Series section to add it': 'افتح المسلسل من قسم المسلسلات لإضافته', 'Whose profile?': 'ملف مَن؟',
    'a kid profile': 'ملف الأطفال', 'Remove from': 'إزالة من ملف', 'Add to': 'إضافة إلى ملف', 'Too many wrong tries. Wait': 'محاولات خاطئة كثيرة. انتظر',
    's.': 'ث.', 'Delete': 'حذف', 'Cancel': 'إلغاء', '" data-i="12">Forgot the PIN?</span>': '" data-i="12">نسيت الرمز؟</span>',
    'Wrong PIN': 'رمز خاطئ', 'Type it again': 'اكتبه مرة أخرى', 'Not the same. Try again': 'غير متطابق. حاول مرة أخرى',
    'No subscription password is saved here. Reinstall Joudify to remove the PIN.': 'لا توجد كلمة سر اشتراك محفوظة هنا. أعد تثبيت Joudify لحذف الرمز.',
    'Forgot the': 'نسيت', '? Type your subscription password': '؟ اكتب كلمة سر اشتراكك', 'Wrong password': 'كلمة السر خاطئة',
    'The': 'تم حذف', 'was removed': '', 'PIN for': 'رمز PIN لملف', 'can remove this PIN: Settings > Profiles': 'يستطيع حذف هذا الرمز: الإعدادات > الملفات الشخصية',
    'Parent PIN': 'رمز الوالدين', 'parent PIN': 'رمز الوالدين', 'PIN': 'رمز PIN', 'Kid profile': 'ملف أطفال', 'Main': 'رئيسي', 'Kid': 'طفل',
    'Normal, watch only': 'عادي، مشاهدة فقط', 'Add a profile': 'إضافة ملف شخصي', 'Add a kid profile': 'إضافة ملف للأطفال',
    'Parent PIN (asked when leaving a kid profile)': 'رمز الوالدين (يُطلب عند الخروج من ملف الأطفال)',
    'To choose what a kid sees: press': 'لاختيار ما يشاهده الطفل: اضغط', 'the green button': 'الزر الأخضر',
    'on a channel, movie, series or category.': 'على قناة أو فيلم أو مسلسل أو تصنيف.', 'A kid profile shows only what you add to it.': 'ملف الأطفال يعرض فقط ما تضيفه إليه.',
    'Profile:': 'الملف الشخصي:', 'Switch to this profile': 'الانتقال إلى هذا الملف', 'Name': 'الاسم', 'Role': 'الدور',
    'Kid (sees only what you add)': 'طفل (يرى فقط ما تضيفه)', 'Can change settings (accounts, options, what kids see)': 'يستطيع تغيير الإعدادات (الحسابات، الخيارات، ما يراه الأطفال)',
    'Daily screen time': 'وقت المشاهدة اليومي', 'No limit': 'بلا حد', 'Add 30 minutes for today': 'إضافة 30 دقيقة لليوم', 'Watched today:': 'شوهد اليوم:',
    'left:': 'المتبقي:', 'min': 'د', 'PIN for this profile (asked when switching to it)': 'رمز PIN لهذا الملف (يُطلب عند الانتقال إليه)',
    'Change the PIN': 'تغيير الرمز', "Remove this profile's PIN": 'حذف رمز هذا الملف', 'Start the app in this profile': 'تشغيل التطبيق على هذا الملف',
    'Delete this profile': 'حذف هذا الملف', 'manages the profiles.': 'يدير الملفات الشخصية.', 'Profiles': 'الملفات الشخصية', "Kid's name": 'اسم الطفل',
    'Profile name': 'اسم الملف الشخصي', 'Current PIN': 'الرمز الحالي', 'PIN switched off': 'تم إيقاف الرمز', 'New PIN for': 'رمز PIN جديد لملف',
    'PIN switched on': 'تم تفعيل الرمز', 'PIN changed': 'تم تغيير الرمز', 'New parent PIN': 'رمز الوالدين الجديد', 'Parent PIN switched on': 'تم تفعيل رمز الوالدين',
    'Change it': 'تغييره', 'Switch it off': 'إيقافه', 'Parent PIN changed': 'تم تغيير رمز الوالدين', 'Parent PIN switched off': 'تم إيقاف رمز الوالدين',
    'Remove the PIN of': 'حذف رمز ملف', 'Remove it': 'حذفه', 'PIN removed': 'تم حذف الرمز', 'Switch to another profile first': 'انتقل إلى ملف آخر أولاً',
    '30 minutes added for today': 'أضيفت 30 دقيقة لليوم', "Who's watching?": 'من يشاهد؟', 'Time is up for today': 'انتهى وقت اليوم',
    /* downloads */
    'Downloaded': 'تم التنزيل', 'Downloading': 'جارٍ التنزيل', 'Waiting (paused while you watch)': 'في الانتظار (متوقف أثناء المشاهدة)', 'Waiting': 'في الانتظار',
    'The file is missing': 'الملف مفقود', 'Failed:': 'فشل:', 'Delete "': 'حذف "', 'Delete the download': 'حذف التنزيل', 'Keep it': 'إبقاؤه',
    'Cancel and delete': 'إلغاء وحذف', 'Remove from the list': 'إزالة من القائمة', 'Resume': 'متابعة', 'Try to connect again': 'محاولة الاتصال من جديد',
    'You are offline': 'أنت غير متصل', 'free space': 'المساحة الحرة', '</b> play / pause or resume  ·  <b>Del</b> delete  ·  <b>': '</b> تشغيل / إيقاف أو متابعة  ·  <b>Del</b> حذف  ·  <b>',
    'This cannot be downloaded': 'لا يمكن تنزيل هذا', 'Download started:': 'بدأ التنزيل:', 'added to downloads': 'أضيفت إلى التنزيلات', 'episode': 'حلقة',
    'These episodes are already in downloads': 'هذه الحلقات موجودة في التنزيلات', 'Download this season': 'تنزيل هذا الموسم', 'Download all episodes': 'تنزيل كل الحلقات',
    'Download (': 'تنزيل (', 'Download': 'تنزيل', 'Downloaded (delete)': 'تم التنزيل (حذف)', 'Downloading...': 'جارٍ التنزيل...', 'of': 'من',
    'Pause downloads while watching': 'إيقاف التنزيلات أثناء المشاهدة', 'Download folder (for new downloads)': 'مجلد التنزيل (للتنزيلات الجديدة)',
    'Open the download folder': 'فتح مجلد التنزيل',
    /* phone remote */
    'Enter the PIN on the': 'أدخل الرمز على', 'Sign in on the': 'سجّل الدخول على', 'Choose a profile on the': 'اختر ملفاً شخصياً على', 'first': 'أولاً',
    'Screen time is over for today': 'انتهى وقت المشاهدة لليوم', 'Not available': 'غير متاح', 'Series not found. Refresh the list.': 'المسلسل غير موجود. حدّث القائمة.',
    'Not found. Refresh the list.': 'غير موجود. حدّث القائمة.', 'Choose an episode': 'اختر حلقة', 'Not in a kid profile': 'غير متاح في ملف الأطفال',
    'Account': 'الحساب', '(playlist)': '(قائمة)', '(Xtream)': '(Xtream)', 'This profile cannot change accounts': 'هذا الملف لا يستطيع تغيير الحسابات',
    'The accounts changed. Open the list again.': 'تغيرت الحسابات. افتح القائمة من جديد.', 'Unknown key': 'مفتاح غير معروف',
    'Select a text box on the': 'اختر مربع نص على', 'first (search, login or a name)': 'أولاً (بحث، تسجيل دخول أو اسم)', 'Nothing is playing': 'لا شيء يعمل الآن',
    'Unknown action': 'إجراء غير معروف', 'Unknown request': 'طلب غير معروف', 'Joudify could not do that': 'تعذر على Joudify تنفيذ ذلك',
    '<div id="remoteCard"><h1>Phone remote</h1>': '<div id="remoteCard"><h1>التحكم من الهاتف</h1>', '<p>Starting...</p>': '<p>جارٍ البدء...</p>',
    '<p><b>1.</b> Connect the phone to the same Wi-Fi as this': '<p><b>1.</b> صِل الهاتف بنفس شبكة Wi-Fi المتصل بها',
    '<p><b>2.</b> Scan the code with the phone camera.</p>': '<p><b>2.</b> امسح الرمز بكاميرا الهاتف.</p>',
    '<p class="rdim">Or open this address in the phone browser and type the code:</p>': '<p class="rdim">أو افتح هذا العنوان في متصفح الهاتف واكتب الرمز:</p>',
    'phone is': 'هاتف', 'phones are': 'هواتف', 'connected now.': 'متصلة الآن.', 'No phone is connected yet.': 'لا يوجد هاتف متصل بعد.',
    '<div class="hnote">Press': '<div class="hnote">اضغط', 'or click to close</div></div>': 'أو انقر للإغلاق</div></div>',
    'Phone remote (control Joudify from a phone on this Wi-Fi)': 'التحكم من الهاتف (تحكم في Joudify من هاتف على نفس الشبكة)',
    'Connect a phone (show the code)': 'ربط هاتف (إظهار الرمز)', 'connected': 'متصل', 'Disconnect all phones': 'فصل كل الهواتف',
    'Start Joudify with Windows, minimized (the phone can connect any time)': 'تشغيل Joudify مع ويندوز مصغّراً (ليتصل الهاتف في أي وقت)',
    /* updates (PC) */
    'Updates work in the installed app': 'التحديث يعمل في النسخة المثبّتة', 'Checking...': 'جارٍ البحث...', 'Up to date': 'آخر إصدار',
    'is ready: install': 'جاهز: ثبّته', 'Installing, Joudify will open again...': 'جارٍ التثبيت، سيفتح Joudify من جديد...',
    'Check for updates': 'البحث عن تحديث', 'is available: Settings to install it': 'متاح: ثبّته من الإعدادات',
    'Look for new versions of Joudify by itself': 'البحث عن إصدارات جديدة من Joudify تلقائياً', 'Joudify version': 'إصدار Joudify',
    'Install Joudify': 'تثبيت Joudify', 'Install now (Joudify closes and opens again)': 'ثبّت الآن (يُغلق Joudify ثم يفتح من جديد)', 'Later': 'لاحقاً',
    'Joudify is up to date': 'Joudify على آخر إصدار',
    'No version has been published yet': 'لم يُنشر أي إصدار بعد', 'The update information is damaged': 'بيانات التحديث تالفة',
    'This update is not signed with the Joudify key, so it will not be installed': 'هذا التحديث غير موقّع بمفتاح Joudify، لذلك لن يُثبَّت',
    'Could not reach the update server, check the internet connection': 'تعذر الوصول إلى خادم التحديثات، تحقق من الاتصال بالإنترنت',
    'The update points somewhere other than GitHub': 'التحديث يشير إلى مكان غير GitHub',
    'The downloaded file does not match the signed one, so it was not installed': 'الملف المنزّل لا يطابق الملف الموقّع، لذلك لم يُثبَّت',
    'Disconnect all phones?': 'فصل كل الهواتف؟', 'Disconnect them (they must pair again)': 'فصلها (ستحتاج إلى الربط من جديد)', 'All phones were disconnected': 'تم فصل كل الهواتف',
    /* login */
    'M3U playlist': 'قائمة M3U', 'Hide': 'إخفاء', 'File:': 'الملف:', 'Choose a playlist file...': 'اختر ملف قائمة...',
    'Add an account or a playlist': 'إضافة حساب أو قائمة', 'Enter your subscription details': 'أدخل بيانات اشتراكك', 'Playlist:': 'القائمة:',
    'Wrong username or password, or the subscription has expired': 'اسم المستخدم أو كلمة السر خطأ، أو انتهى الاشتراك', 'Account:': 'الحساب:',
    'valid until': 'صالح حتى', 'Please fill in server, username and password': 'يرجى إدخال الخادم واسم المستخدم وكلمة السر',
    'Reading the playlist...': 'جارٍ قراءة القائمة...', 'No channels were found in this file': 'لم يُعثر على قنوات في هذا الملف',
    'Enter the playlist address (http://...) or choose a file': 'أدخل عنوان القائمة (http://...) أو اختر ملفاً', 'Connecting...': 'جارٍ الاتصال...',
    'Could not read this file': 'تعذرت قراءة هذا الملف', 'Connecting to': 'جارٍ الاتصال بـ', 'Removed. Connecting to': 'تم الحذف. جارٍ الاتصال بـ',
    'Logged out': 'تم تسجيل الخروج', 'saved - leave empty to use it': 'محفوظة - اتركها فارغة لاستخدامها', '. Press': '. اضغط',
    /* platform */
    'If the phone cannot open the address, allow Joudify in the Windows Firewall question (Private networks).': 'إذا لم يستطع الهاتف فتح العنوان، اسمح لـ Joudify في سؤال جدار حماية ويندوز (الشبكات الخاصة).',
    'Press F on any channel, movie or series to add it.': 'اضغط F على أي قناة أو فيلم أو مسلسل لإضافته.',
    '<b>F11</b> full screen  ·  <b>F1</b> all keys': '<b>F11</b> ملء الشاشة  ·  <b>F1</b> كل المفاتيح',
    'Everywhere': 'في كل مكان', 'Arrows / Enter': 'الأسهم / Enter', 'move / open': 'تنقّل / فتح', 'Esc or Backspace': 'Esc أو Backspace',
    'jump to a section': 'الانتقال إلى قسم', '/ or Ctrl+F': '/ أو Ctrl+F', 'page, first / last': 'صفحة، الأول / الأخير', 'full screen': 'ملء الشاشة',
    'switch profile': 'تبديل الملف الشخصي', 'F1 or ?': 'F1 أو ?', 'this list': 'هذه القائمة', 'Lists': 'القوائم', 'H (on a category)': 'H (على تصنيف)',
    'hide / un-hide': 'إخفاء / إظهار', 'add to / remove from the kid profile': 'إضافة إلى / إزالة من ملف الأطفال', 'download a movie or episode': 'تنزيل فيلم أو حلقة',
    'T (movie or series page)': 'T (صفحة فيلم أو مسلسل)', 'Del (Downloads)': 'Del (التنزيلات)', 'delete a download': 'حذف تنزيل', '0-9 (Live TV)': '0-9 (البث المباشر)',
    'channel number': 'رقم القناة', 'Watching a movie or episode': 'أثناء مشاهدة فيلم أو حلقة', 'Space or Enter': 'Space أو Enter', 'pause / continue': 'إيقاف / متابعة',
    'Left / Right': 'يمين / يسار', '30 seconds back / forward': '30 ثانية للخلف / للأمام', 'Shift + Left / Right': 'Shift + يمين / يسار', '10 seconds': '10 ثوانٍ',
    'Ctrl + Left / Right': 'Ctrl + يمين / يسار', '5 minutes': '5 دقائق', 'jump to 0% ... 90%': 'الانتقال إلى 0% ... 90%',
    'start again from the beginning': 'البدء من جديد', 'next / previous episode': 'الحلقة التالية / السابقة', 'Watching live TV': 'أثناء البث المباشر',
    'next / previous channel': 'القناة التالية / السابقة', 'pause / back to live': 'إيقاف / عودة إلى المباشر', 'Watching, always': 'أثناء المشاهدة دائماً',
    'Up / Down (movies), + / -': 'أعلى / أسفل (الأفلام)، + / -', 'audio track / subtitles': 'مسار الصوت / الترجمة', 'picture: fit, fill, stretch': 'الصورة: ملائم، ملء، تمديد',
    'stream info (buffer, speed, stalls)': 'معلومات البث (المخزن، السرعة، التوقفات)', 'open in VLC': 'فتح في VLC', 'back to the list': 'العودة إلى القائمة',
    'Cannot play this video here. Press V to open it in VLC.': 'لا يمكن تشغيل هذا الفيديو هنا. اضغط V لفتحه في VLC.',
    'The phone remote could not start on this TV': 'تعذر تشغيل التحكم من الهاتف على هذا التلفزيون',
    'The phone remote works while Joudify is open on the TV.': 'التحكم من الهاتف يعمل ما دام Joudify مفتوحاً على التلفزيون.',
    'Press the yellow button on any channel, movie or series to add it.': 'اضغط الزر الأصفر على أي قناة أو فيلم أو مسلسل لإضافته.',
    'This TV cannot play this video format.': 'هذا التلفزيون لا يستطيع تشغيل هذه الصيغة.',
    /* index.html */
    'Search...': 'ابحث...', 'Server': 'الخادم', 'Username': 'اسم المستخدم', 'Password': 'كلمة السر', 'Connect': 'اتصال', 'OK': 'موافق',
    'Locked · click here to unlock': 'مقفل · انقر هنا لفتح القفل', 'Unlock': 'فتح القفل', 'Type:': 'النوع:', 'Preview picture on the play bar for streamed movies': 'صورة معاينة على شريط التشغيل للأفلام من الخادم',
    'This opens a second connection to your provider. If movies stop when you point at the bar, turn it off.': 'هذا يفتح اتصالاً ثانياً بمزوّد الخدمة. إذا توقفت الأفلام عند الإشارة إلى الشريط فأوقف هذا الخيار.', 'PC': 'الكمبيوتر', 'TV': 'التلفزيون', 'All downloads': 'كل التنزيلات', 'In progress': 'قيد التنزيل', ' episodes': ' حلقات', 'Failed': 'فشل', 'Delete all its downloaded episodes': 'حذف كل حلقاته المنزّلة',
    '</b> open the episodes  ·  <b>Del</b> delete  ·  <b>': '</b> فتح الحلقات  ·  <b>Del</b> حذف  ·  <b>', 'The profiles changed. Open the list again.': 'تغيّرت الملفات الشخصية. افتح القائمة من جديد.', 'Playlist URL': 'عنوان القائمة',
    'My playlist': 'قائمتي', 'Watch downloads (offline)': 'مشاهدة التنزيلات (بدون اتصال)', 'You can watch again tomorrow.': 'يمكنك المشاهدة من جديد غداً.',
    '\u2039 Back': '\u203a رجوع', 'back': 'رجوع', 'search': 'بحث', 'volume': 'مستوى الصوت', 'mute': 'كتم', 'Server replied 404': 'رد الخادم: 404'
  };
  A.dict = AR;

  A.t = function (s) {
    var m, v;
    if (!A.rtl || typeof s !== 'string' || !s) return s;
    v = AR[s];
    if (v != null) return v;
    m = /^([\s·]*)([\s\S]*?)([\s·]*)$/.exec(s);
    v = AR[m[2]];
    return v == null ? s : m[1] + v + m[3];
  };

  /* texts written in index.html: translated once, when the page is ready */
  function walk(el) {
    var n, i, t, a = ['placeholder', 'title'];
    for (n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { t = A.t(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
      else if (n.nodeType === 1 && n.tagName !== 'SCRIPT') {
        for (i = 0; i < a.length; i++) if (n.getAttribute(a[i])) n.setAttribute(a[i], A.t(n.getAttribute(a[i])));
        walk(n);
      }
    }
  }
  /* this script is the first one at the end of <body>: the page's own texts are all there */
  document.documentElement.setAttribute('lang', A.lang);
  if (A.rtl && document.body) {
    document.body.setAttribute('dir', 'rtl');
    document.body.className += ' rtl';
    walk(document.body);
  }
})();
