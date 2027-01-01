import api from '../api/client';

/**
 * Automatic English <-> Amharic UI translator for remaining hardcoded strings
 * across operational workstations, tabs, modals, tables, and form controls.
 *
 * Uses Gemini API (/api/v1/translate) with localStorage caching and built-in
 * dictionary fallback. Preserves original English text in WeakMaps so switching
 * back to English always restores the exact original strings cleanly.
 */

const EN_TO_AM = {
  // Common actions & buttons
  'Add': 'ጨምር',
  'Save': 'አስቀምጥ',
  'Cancel': 'ሰርዝ',
  'Close': 'ዝጋ',
  'Delete': 'አስወግድ',
  'Remove': 'አስወግድ',
  'Edit': 'አርትዕ',
  'View': 'ይመልከቱ',
  'Print': 'አትም',
  'Submit': 'ላክ',
  'Confirm': 'አረጋግጥ',
  'Approve': 'አጽድቅ',
  'Reject': 'ውድቅ አድርግ',
  'Return': 'መልስ',
  'Verify': 'አረጋግጥ',
  'Activate': 'አንቃ',
  'Deactivate': 'አቦዝን',
  'Unlock': 'ክፈት',
  'Reset': 'ዳግም አስጀምር',
  'Reset Password': 'የይለፍ ቃል ዳግም አስጀምር',
  'Change Password': 'የይለፍ ቃል ቀይር',
  'Save Changes': 'ለውጦችን አስቀምጥ',
  'Apply Filters': 'ማጣሪያ ተግብር',
  'Clear Filters': 'ማጣሪያ አጽዳ',
  'Reset Filters': 'ማጣሪያ አጽዳ',
  'Export CSV': 'CSV አውርድ',
  'Download Template': 'ናሙና አውርድ',
  'Upload CSV': 'CSV ጫን',
  'Import CSV': 'CSV አስገባ',
  'Search': 'ፈልግ',
  'Loading...': 'በመጫን ላይ...',
  'Actions': 'ተግባራት',
  'Action': 'ተግባር',
  'Status': 'ሁኔታ',
  'Type': 'አይነት',
  'Code': 'ኮድ',
  'Name': 'ስም',
  'Amharic': 'አማርኛ',
  'Unit': 'መለኪያ',
  'Note': 'ማስታወሻ',
  'Reason': 'ምክንያት',
  'Date': 'ቀን',
  'Period': 'ወር / ጊዜ',
  'Details': 'ዝርዝር',
  'Description': 'መግለጫ',
  'Category': 'ምድብ',
  'Office': 'ቢሮ',
  'Role': 'ሚና',
  'Phone': 'ስልክ',
  'Email': 'ኢሜይል',
  'Username': 'የተጠቃሚ ስም',
  'Password': 'የይለፍ ቃል',
  'Full Name': 'ሙሉ ስም',
  'Quantity': 'መጠን',
  'Total': 'ድምር',
  'Yes': 'አዎ',
  'No': 'አይ',
  'All': 'ሁሉም',
  'Optional': 'አማራጭ',
  'Pending': 'በመጠባበቅ ላይ',
  'OK': 'ጥሩ',
  'Locked': 'ተቆልፏል',

  // Status badges
  'active': 'ንቁ',
  'inactive': 'ቦዘኔ',
  'pending': 'በመጠባበቅ ላይ',
  'approved': 'ጸድቋል',
  'rejected': 'ውድቅ ተደርጓል',
  'cancelled': 'ተሰርዟል',
  'dispatched': 'ተልኳል',
  'received': 'ደርሷል',
  'received with shortage': 'በእጥረት ደርሷል',
  'allocated': 'ተደልድሏል',
  'letter issued': 'ደብዳቤ ተሰጥቷል',
  'verified': 'ተረጋግጧል',
  'registered': 'ተመዝግቧል',
  'returned': 'ተመልሷል',
  'suspended': 'ታግዷል',
  'available': 'ዝግጁ',
  'expired': 'ጊዜው ያለፈ',
  'healthy': 'ጤናማ',

  // Role labels
  'admin': 'አስተዳዳሪ',
  'zone_officer': 'የዞን ኃላፊ',
  'woreda_officer': 'የወረዳ ኃላፊ',
  'kebele_officer': 'የቀበሌ ኃላፊ',
  'distributer': 'አከፋፋይ',
  'Admin': 'አስተዳዳሪ',
  'Zone Officer': 'የዞን ኃላፊ',
  'Woreda Officer': 'የወረዳ ኃላፊ',
  'Kebele Officer': 'የቀበሌ ኃላፊ',
  'Distributer': 'አከፋፋይ',
  'Zone Distributer': 'የዞን አከፋፋይ',
  'Woreda Distributer': 'የወረዳ አከፋፋይ',
  'Kebele Distributer': 'የቀበሌ አከፋፋይ',

  // ZoneExpertPage
  'Zone Officer Workstation': 'የዞን ኃላፊ የስራ ገጽ',
  'Zone Overview': 'የዞን አጠቃላይ እይታ',
  'Woredas in Zone': 'በዞኑ ያሉ ወረዳዎች',
  'Pending Supply Orders': 'በመጠባበቅ ላይ ያሉ ትዕዛዞች',
  'Shortage Orders': 'እጥረት ያጋጠማቸው ትዕዛዞች',
  'Expiring (≤ 30 Days)': 'ጊዜው የሚያበቃ (≤ 30 ቀናት)',
  'Run Daily Alert Scan': 'የዕለት ማንቂያ ፍተሻ አሂድ',
  'Allocate Goods to Woredas': 'ለወረዳዎች ሸቀጥ ደልድል',
  'Allocate Monthly Goods to Woredas': 'ወርሃዊ ሸቀጦችን ለወረዳዎች ደልድል',
  'Publish Monthly Allocations': 'ወርሃዊ ድልድል አውጣ',
  'Split Equally': 'እኩል አካፍል',
  'Official Price (ETB)': 'ኦፊሴላዊ ዋጋ (ብር)',
  'Quota / Person': 'ኮታ በሰው',
  'Min / Household': 'ዝቅተኛ / አባወራ',
  'Max / Household': 'ከፍተኛ / አባወራ',
  'Allocation Note (Optional)': 'የድልድል ማስታወሻ (አማራጭ)',
  'Monthly allocation directive...': 'ወርሃዊ የድልድል መመሪያ...',
  'North Shewa Woredas / City Administrations': 'የሰሜን ሸዋ ወረዳዎች / ከተማ አስተዳደሮች',
  'Add Woreda / City Administration': 'ወረዳ / ከተማ አስተዳደር ጨምር',
  'Add Woreda / City Admin + Officer': 'ወረዳ / ከተማ አስተዳደር + ኃላፊ ጨምር',
  'Create Woreda / City Administration & Officer': 'ወረዳ / ከተማ አስተዳደር እና ኃላፊ ፍጠር',
  'Choose Added Woreda / City Administration (or create new)': 'የተጨመረ ወረዳ / ከተማ አስተዳደር ይምረጡ (ወይም አዲስ ይፍጠሩ)',
  '— Create New Woreda / City Administration —': '— አዲስ ወረዳ / ከተማ አስተዳደር ፍጠር —',
  'Woreda (Rural Woreda)': 'ወረዳ (ገጠር ወረዳ)',
  'City Administration': 'ከተማ አስተዳደር',
  'Woreda': 'ወረዳ',
  'Woreda / City Administration Name': 'የወረዳ / ከተማ አስተዳደር ስም',
  'Woreda / City Administration Name (English)': 'የወረዳ / ከተማ አስተዳደር ስም (እንግሊዝኛ)',
  'Name (Amharic, Optional)': 'ስም (አማርኛ፣ አማራጭ)',
  'Officer Full Name': 'የኃላፊው ሙሉ ስም',
  'Officer Username': 'የኃላፊው የተጠቃሚ ስም',
  'Officer Phone (Optional)': 'የኃላፊው ስልክ (አማራጭ)',
  'Officer Password': 'የኃላፊው የይለፍ ቃል',
  'Distributer Full Name': 'የአከፋፋዩ ሙሉ ስም',
  'Distributer Username': 'የአከፋፋዩ የተጠቃሚ ስም',
  'Distributer Phone (Optional)': 'የአከፋፋዩ ስልክ (አማራጭ)',
  'Distributer Password': 'የአከፋፋዩ የይለፍ ቃል',
  'Create Woreda & Staff': 'ወረዳ እና ሰራተኞች ፍጠር',
  'Also register valid Woreda Distributer now (visible to Zone Distributer)': 'የወረዳ አከፋፋዩንም አሁን መዝግብ (ለዞን አከፋፋይ ይታያል)',
  'Goods Catalog': 'የሸቀጦች ዝርዝር',
  '+ Add Commodity': '+ ሸቀጥ ጨምር',
  'Add Essential Commodity': 'መሰረታዊ ሸቀጥ ጨምር',
  'Commodity Name': 'የሸቀጥ ስም',
  'Amharic Name': 'የአማርኛ ስም',
  'Optional Price Ceiling (ETB)': 'የዋጋ ጣሪያ (ብር፣ አማራጭ)',
  'Ceiling (ETB)': 'የዋጋ ጣሪያ (ብር)',
  'Save Commodity': 'ሸቀጥ አስቀምጥ',
  'Monthly Quota Rules': 'ወርሃዊ የኮታ ደንቦች',
  'Set Quota Rule': 'የኮታ ደንብ አስቀምጥ',
  'Set Monthly Quota Rule': 'ወርሃዊ የኮታ ደንብ አስቀምጥ',
  'Save Quota Rule': 'የኮታ ደንብ አስቀምጥ',
  'Commodity': 'ሸቀጥ',
  'Per Person': 'በሰው',
  'Min Household': 'ዝቅተኛ አባወራ',
  'Max Household': 'ከፍተኛ አባወራ',
  'Quantity Per Person (Monthly)': 'መጠን በሰው (ወርሃዊ)',
  'Minimum Per Household (e.g. 2 for 1–2 members)': 'ዝቅተኛ በአባወራ (ለምሳሌ 2 ለ1–2 ቤተሰብ)',
  'Maximum Per Household (e.g. 5 for 5+ members)': 'ከፍተኛ በአባወራ (ለምሳሌ 5 ለ5+ ቤተሰብ)',
  'Hierarchical Staff Under Zone': 'በዞን ስር ያሉ ሰራተኞች',
  'Add Woreda Officer': 'የወረዳ ኃላፊ ጨምር',
  'Add Woreda Distributer': 'የወረዳ አከፋፋይ ጨምር',
  'Add Zone Distributer': 'የዞን አከፋፋይ ጨምር',
  'Create Woreda Officer': 'የወረዳ ኃላፊ ፍጠር',
  'Create Woreda Distributer': 'የወረዳ አከፋፋይ ፍጠር',
  'Create Zone Distributer': 'የዞን አከፋፋይ ፍጠር',
  'Target Woreda / City Administration': 'የታለመ ወረዳ / ከተማ አስተዳደር',
  'Select Woreda or City Administration...': 'ወረዳ ወይም ከተማ አስተዳደር ይምረጡ...',
  '+ Add Woreda / City Admin': '+ ወረዳ / ከተማ አስተዳደር ጨምር',
  'No staff accounts added by you yet.': 'እስካሁን እርስዎ የጨመሩት ሰራተኛ የለም።',
  'Allocated': 'የተደለደለ',
  'Price / Quota': 'ዋጋ / ኮታ',
  'Collection Letter': 'የመረከቢያ ደብዳቤ',
  'Authorized Distributer': 'የተወከለ አከፋፋይ',
  'Pending Woreda Letter': 'የወረዳ ደብዳቤ በመጠባበቅ ላይ',
  'Select Commodity...': 'ሸቀጥ ይምረጡ...',
  'No monthly Woreda allocations published yet.': 'እስካሁን ወርሃዊ የወረዳ ድልድል አልወጣም።',

  // WoredaOfficerPage
  'Woreda Officer Workstation': 'የወረዳ ኃላፊ የስራ ገጽ',
  'Verify Selected': 'የተመረጡትን አረጋግጥ',
  'Ration ID': 'የራሽን መታወቂያ',
  'Household Head': 'የቤተሰብ ኃላፊ',
  'Fayda / Kebele ID': 'ፋይዳ / የቀበሌ መታወቂያ',
  'Kebele': 'ቀበሌ',
  'Family Size': 'የቤተሰብ ብዛት',
  'Actions (W3 Step 2)': 'ተግባራት (ማረጋገጫ)',
  'Return with Reason': 'በምክንያት መልስ',
  'No households awaiting Woreda verification.': 'የወረዳ ማረጋገጫ የሚጠብቅ አባወራ የለም።',
  'Return Household to Kebele Officer': 'አባወራውን ለቀበሌ ኃላፊ መልስ',
  'Mandatory Return Reason': 'የመመለሻ ምክንያት (ግዴታ)',
  'Return Household': 'አባወራውን መልስ',
  'Kebeles in Your Woreda': 'በወረዳዎ ያሉ ቀበሌዎች',
  'Add Kebele': 'ቀበሌ ጨምር',
  'Add Kebele + Kebele Officer': 'ቀበሌ + የቀበሌ ኃላፊ ጨምር',
  'Create Kebele & Kebele Officer': 'ቀበሌ እና የቀበሌ ኃላፊ ፍጠር',
  'Choose Added Kebele (or create new)': 'የተጨመረ ቀበሌ ይምረጡ (ወይም አዲስ ይፍጠሩ)',
  '— Create New Kebele —': '— አዲስ ቀበሌ ፍጠር —',
  'Kebele Name': 'የቀበሌ ስም',
  'Kebele Name (English)': 'የቀበሌ ስም (እንግሊዝኛ)',
  'Kebele Name (Amharic, Optional)': 'የቀበሌ ስም (አማርኛ፣ አማራጭ)',
  'Kebele Code': 'የቀበሌ ኮድ',
  'Kebele Officer Name': 'የቀበሌ ኃላፊ ስም',
  'Save Kebele': 'ቀበሌ አስቀምጥ',
  'Create Kebele & Officer': 'ቀበሌ እና ኃላፊ ፍጠር',
  'Woreda Distributers & Kebele Staff': 'የወረዳ አከፋፋዮች እና የቀበሌ ሰራተኞች',
  'Add Kebele Officer': 'የቀበሌ ኃላፊ ጨምር',
  'Add Kebele Distributer': 'የቀበሌ አከፋፋይ ጨምር',
  'Add Woreda Distributer': 'የወረዳ አከፋፋይ ጨምር',
  'Create Kebele Officer': 'የቀበሌ ኃላፊ ፍጠር',
  'Create Kebele Distributer': 'የቀበሌ አከፋፋይ ፍጠር',
  'Target Kebele': 'የታለመ ቀበሌ',
  'Select Kebele...': 'ቀበሌ ይምረጡ...',
  '+ Add Kebele': '+ ቀበሌ ጨምር',
  '1. Monthly Goods Allocated to Your Woreda by Zone Officer': '1. በዞን ኃላፊ ለወረዳዎ የተደለደሉ ወርሃዊ ሸቀጦች',
  '2. Allocate Woreda Stock to Kebeles': '2. የወረዳ ክምችትን ለቀበሌዎች ደልድል',
  'Allocate to Kebeles': 'ለቀበሌዎች ደልድል',
  'Allocate Woreda Stock to Kebeles': 'የወረዳ ክምችትን ለቀበሌዎች ደልድል',
  'Publish Kebele Allocations': 'የቀበሌ ድልድል አውጣ',
  'Issue Letter': 'ደብዳቤ ስጥ',
  'Issue Collection Letter': 'የመረከቢያ ደብዳቤ ስጥ',
  'Issue One-Time Letter': 'የአንድ ጊዜ ደብዳቤ ስጥ',
  'Select Valid Woreda Distributer *': 'ትክክለኛ የወረዳ አከፋፋይ ይምረጡ *',
  'Select Woreda Distributer...': 'የወረዳ አከፋፋይ ይምረጡ...',
  'Letter Note (Optional)': 'የደብዳቤ ማስታወሻ (አማራጭ)',
  'No monthly Zone allocations published for your Woreda yet.': 'ለወረዳዎ እስካሁን ወርሃዊ የዞን ድልድል አልወጣም።',
  'No Kebele allocations published yet.': 'እስካሁን የቀበሌ ድልድል አልወጣም።',
  'Allocated Qty': 'የተደለደለ መጠን',
  'Price / Family Quota': 'ዋጋ / የቤተሰብ ኮታ',
  'Letter No': 'የደብዳቤ ቁጥር',

  // KebeleOfficerPage
  'Kebele Officer Workstation': 'የቀበሌ ኃላፊ የስራ ገጽ',
  'Households Registry': 'የአባወራዎች መዝገብ',
  'Order from Woreda': 'ከወረዳ ይዘዙ',
  'Kebele Distributers': 'የቀበሌ አከፋፋዮች',
  'Assigned Gots (Option B)': 'የተመደቡ ጎጦች',
  'Assigned To': 'የተመደበበት ጎጥ',
  'Target Got': 'የታለመ ጎጥ',
  'All Gots in Kebele': 'በቀበሌው ያሉ ሁሉም ጎጦች',
  'All Gots': 'ሁሉም ጎጦች',
  'Assign Gots': 'ጎጦች መድብ',
  'Save Got Assignment': 'የጎጥ ምደባ አስቀምጥ',
  'Receipt No': 'የደረሰኝ ቁጥር',
  'Household': 'አባወራ',
  'Items': 'ሸቀጦች',
  'Decision (BR-21 / W8)': 'ውሳኔ',
  'Approve Reversal': 'ተመላሹን አጽድቅ',
  'Approve Distribution Reversal': 'የስርጭት ተመላሽ አጽድቅ',
  'Reject Distribution Reversal': 'የስርጭት ተመላሽ ውድቅ አድርግ',
  'Confirm Approval': 'ማጽደቁን አረጋግጥ',
  'Confirm Rejection': 'ውድቅ ማድረጉን አረጋግጥ',
  'Mandatory Rejection Reason': 'የውድቅ ማድረጊያ ምክንያት (ግዴታ)',
  'Approval Note (Optional)': 'የማጽደቂያ ማስታወሻ (አማራጭ)',
  'Return Reason': 'የመመለሻ ምክንያት',
  'No distribution reversal requests awaiting approval.': 'ማጽደቅ የሚጠብቅ የስርጭት ተመላሽ ጥያቄ የለም።',
  'No returned registrations.': 'የተመለሱ ምዝገባዎች የሉም።',
  'No Kebele Distributers added by you yet.': 'እስካሁን እርስዎ የጨመሩት የቀበሌ አከፋፋይ የለም።',
  'Select Valid Kebele Distributer *': 'ትክክለኛ የቀበሌ አከፋፋይ ይምረጡ *',
  'Select Kebele Distributer...': 'የቀበሌ አከፋፋይ ይምረጡ...',
  'Monthly Goods Allocated by Woreda Officer': 'በወረዳ ኃላፊ የተደለደሉ ወርሃዊ ሸቀጦች',
  'No monthly Woreda allocations published for this Kebele yet.': 'ለዚህ ቀበሌ እስካሁን ወርሃዊ የወረዳ ድልድል አልወጣም።',

  // BeneficiariesPage
  'Register Household': 'አባወራ መዝግብ',
  'Head Name': 'የቤተሰብ ኃላፊ ስም',
  'Gender': 'ጾታ',
  'Male': 'ወንድ',
  'Female': 'ሴት',
  'Marital Status': 'የጋብቻ ሁኔታ',
  'Single': 'ያላገባ',
  'Married': 'ያገባ',
  'Divorced': 'የተፋታ',
  'Widowed': 'ባለቤቱ ያረፈ',
  'ID Type': 'የመታወቂያ አይነት',
  'Fayda (National ID)': 'ፋይዳ (ብሔራዊ መታወቂያ)',
  'Kebele ID': 'የቀበሌ መታወቂያ',
  'ID Number': 'የመታወቂያ ቁጥር',
  'Phone Number': 'ስልክ ቁጥር',
  'Got': 'ጎጥ',
  'House Number': 'የቤት ቁጥር',
  'Address': 'አድራሻ',
  'Family Members': 'የቤተሰብ አባላት',
  'Add Member': 'አባል ጨምር',
  'Remove': 'አስወግድ',
  'Relationship': 'ዝምድና',
  'Age': 'እድሜ',
  'Spouse': 'የትዳር ጓደኛ',
  'Child': 'ልጅ',
  'Parent': 'ወላጅ',
  'Other': 'ሌላ',
  'Submit Registration': 'ምዝገባውን ላክ',
  'Update Household': 'አባወራውን አዘምን',
  'Resubmit': 'በድጋሚ ላክ',
  'Reassign Head': 'ኃላፊውን ቀይር',
  'Transfer Household': 'አባወራውን አዛውር',

  // Inventory & Storekeeper
  'Inventory & Stock Counts': 'ክምችት እና የስቶክ ቆጠራ',
  'Receive Supplier Delivery': 'ከአቅራቢ የመጣ ጭነት መዝግብ',
  'Physical Stock Count': 'አካላዊ የስቶክ ቆጠራ',
  'Batch Number': 'የባች ቁጥር',
  'Expiry Date': 'የሚያበቃበት ቀን',
  'Supplier': 'አቅራቢ',
  'Balance After': 'ቀሪ ሚዛን',
  'Movement Type': 'የእንቅስቃሴ አይነት',
  'Book Balance': 'የመዝገብ ሚዛን',
  'Counted Quantity': 'የተቆጠረ መጠን',
  'Variance': 'ልዩነት',
  'Adjustment': 'ማስተካከያ',
  'Write-Off': 'መሰረዝ / ብክነት',
  'Distributer Workstation': 'የአከፋፋይ የስራ ገጽ',
  'Confirm Receipt': 'መድረሱን አረጋግጥ',
  'Dispatch': 'ላክ',
  'Dispatched': 'ተልኳል',

  // Supply Orders & Distribution
  'Goods Requests': 'የሸቀጥ ጥያቄዎች',
  'Supply Orders': 'የአቅርቦት ትዕዛዞች',
  'New Order': 'አዲስ ትዕዛዝ',
  'Order No': 'የትዕዛዝ ቁጥር',
  'Requested': 'የተጠየቀ',
  'Approved': 'የጸደቀ',
  'Sent': 'የተላከ',
  'Received': 'የደረሰ',
  'Shortage': 'እጥረት',
  'New Distribution': 'አዲስ ስርጭት',
  'Distribute': 'አሰራጭ',
  'Distribution History': 'የስርጭት ታሪክ',
  'Request Reversal': 'ተመላሽ ጠይቅ',
  'Proxy Collector': 'ተወካይ ተቀባይ',
  'Print Receipt': 'ደረሰኝ አትም',
  'Quota Remaining': 'ቀሪ ኮታ',
  'Quota Used': 'የተጠቀመው ኮታ',
  'Allowed Quota': 'የተፈቀደ ኮታ',

  // Password Requirements
  'At least 8 characters': 'ቢያንስ 8 ቁምፊዎች',
  'At least one uppercase letter': 'ቢያንስ አንድ ትልቅ ፊደል',
  'At least one lowercase letter': 'ቢያንስ አንድ ትንሽ ፊደል',
  'At least one number': 'ቢያንስ አንድ ቁጥር',
  'At least one special character': 'ቢያንስ አንድ ልዩ ምልክት',
  'Must not contain username': 'የተጠቃሚ ስም መያዝ የለበትም',

  // Login & Alerts & Audit
  'Sign In': 'ግባ',
  'Sign Out': 'ውጣ',
  'Signing In...': 'በመግባት ላይ...',
  'Access System Admin Console': 'ወደ አስተዳዳሪ ኮንሶል ግባ',
  'Staff Login': 'የሰራተኞች መግቢያ',
  'System Admin': 'የሥርዓት አስተዳዳሪ',
  'Reports': 'ሪፖርቶች',
  'Alerts & Notifications': 'ማንቂያዎች እና ማሳወቂያዎች',
  'Audit Log': 'የኦዲት መዝገብ',
  'Immutable Audit Log': 'የማይቀየር የኦዲት መዝገብ',
  'Timestamp': 'ጊዜ',
  'Actor': 'ፈጻሚ',
  'Entity': 'አካል',
  'IP Address': 'IP አድራሻ',
  'No records found.': 'ምንም መዝገብ አልተገኘም።',
  'No data available.': 'ምንም መረጃ የለም።',
  'Filter': 'አጣራ',
  'Refresh': 'አድስ',
  'Back': 'ተመለስ',
  'Next': 'ቀጣይ',
  'Previous': 'ቀዳሚ',
  'Showing': 'በማሳየት ላይ',
  'of': 'ከ',
  'Order / Letter': 'ትዕዛዝ / ደብዳቤ',
  'Transfer Note': 'የዝውውር ሰነድ',
  'Route': 'መስመር',
  'Sent / Received / Shortage': 'የተላከ / የደረሰ / እጥረት',
  'Shortage Review': 'የእጥረት ግምገማ',
  'none': 'ምንም',
  'All Transfer Statuses': 'ሁሉም የዝውውር ሁኔታዎች',
  'In Transit (Dispatched)': 'በመንገድ ላይ (ተልኳል)',
  'Received in Full': 'በሙሉ ደርሷል',
  'Received with Shortage': 'በእጥረት ደርሷል',
  'All Commodities': 'ሁሉም ሸቀጦች',
  'All Statuses': 'ሁሉም ሁኔታዎች',
  'All Levels': 'ሁሉም ደረጃዎች',
  'Filters:': 'ማጣሪያዎች፡',
  'All Accessible Offices': 'ሁሉም ቢሮዎች',
  'Summary': 'ማጠቃለያ',
  'By Office': 'በቢሮ',
  'By Item': 'በእቃ',
  'View:': 'እይታ፡',
  'Offices': 'ቢሮዎች',
  'Items Tracked': 'እቃዎች',
  'Active Stock Rows': 'ክምችት ያላቸው',
  'Rows with Shortage': 'እጥረት ያለባቸው',
  'Total Items': 'ጠቅላላ እቃዎች',
  'In Stock': 'በመጋዘን ያሉ',
  'Items Given Out': 'የወጡ እቃዎች',
  'Finished Items': 'ያለቁ እቃዎች',
  'Item': 'እቃ',
  'Allocated': 'የተመደበ',
  'Received': 'የተቀበለው',
  'Given Out': 'የወጣው',
  'Left': 'የቀረው',
  'Shortage': 'እጥረት',
  'Stock': 'ክምችት',
  'Deliveries': 'መላኪያዎች',
  'Distribution': 'ስርጭት',
  'Households': 'አባወራዎች',
  'Export CSV (Excel)': 'CSV (Excel) አውርድ',
  'Print / Save PDF': 'አትም / PDF አስቀምጥ',
  'From date': 'ከቀን',
  'To date': 'እስከ ቀን'
};

// Regex patterns for dynamic labels like "Delete All (3)" or "Woredas (2)"
const DYNAMIC_PATTERNS = [
  [/^Delete All \((\d+)\)$/, 'ሁሉንም አስወግድ ($1)'],
  [/^Remove All \((\d+)\)$/, 'ሁሉንም አስወግድ ($1)'],
  [/^Verify Selected \((\d+)\)$/, 'የተመረጡትን አረጋግጥ ($1)'],
  [/^Print (.+)$/, '$1 አትም'],
  [/^Zone Office \((\d+)\)$/, 'የዞን ቢሮ ($1)'],
  [/^Zone Officers & Recovery \((\d+)\)$/, 'የዞን ኃላፊዎች እና መልሶ ማግኛ ($1)'],
  [/^Monthly Woreda Allocations \((\d+)\)$/, 'ወርሃዊ የወረዳ ድልድል ($1)'],
  [/^Woredas \/ City Administrations \((\d+)\)$/, 'ወረዳዎች / ከተማ አስተዳደሮች ($1)'],
  [/^Goods & Quota Rules \((\d+)\)$/, 'ሸቀጦች እና የኮታ ደንቦች ($1)'],
  [/^Woreda Officers & Distributers \((\d+)\)$/, 'የወረዳ ኃላፊዎች እና አከፋፋዮች ($1)'],
  [/^Review Woreda Orders \((\d+)\)$/, 'የወረዳ ትዕዛዞችን ይገምግሙ ($1)'],
  [/^Verify Households \((\d+)\)$/, 'አባወራዎችን ያረጋግጡ ($1)'],
  [/^Monthly Allocations & Letters \((\d+)\)$/, 'ወርሃዊ ድልድል እና ደብዳቤዎች ($1)'],
  [/^Kebeles \((\d+)\)$/, 'ቀበሌዎች ($1)'],
  [/^Woreda & Kebele Staff \((\d+)\)$/, 'የወረዳ እና ቀበሌ ሰራተኞች ($1)'],
  [/^Pending Reversals \((\d+)\)$/, 'በመጠባበቅ ላይ ያሉ ተመላሾች ($1)'],
  [/^Returned Households \((\d+)\)$/, 'የተመለሱ አባወራዎች ($1)'],
  [/^All Kebeles \((\d+) pending\)$/, 'ሁሉም ቀበሌዎች ($1 በመጠባበቅ ላይ)'],
  [/^Supply Orders \((\d+) pending\)$/, 'የአቅርቦት ትዕዛዞች ($1 በመጠባበቅ ላይ)'],
  [/^Notifications \((\d+) unread\)$/, 'ማሳወቂያዎች ($1 ያልተነበቡ)'],
  [/^Reset Password: (.+)$/, 'የይለፍ ቃል ዳግም አስጀምር: $1'],
  [/^Recover \/ Reset Password: (.+)$/, 'የይለፍ ቃል መልስ / ዳግም አስጀምር: $1'],
  [/^Assign Gots — (.+)$/, 'ጎጦች መድብ — $1'],
  [/^Monthly Woreda Allocations \((.+)\)$/, 'ወርሃዊ የወረዳ ድልድል ($1)'],
  [/^(.+) \((\d+) total\)$/, '$1 (ጠቅላላ $2)']
];

const originalTextMap = new WeakMap();
const lastTranslatedMap = new WeakMap();
const originalAttrMap = new WeakMap();
const lastTranslatedAttrMap = new WeakMap();
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'NOSCRIPT']);
const STORAGE_KEY = 'gemini_am_translations_v1';

let currentLang = 'en';
let observer = null;
let geminiCache = {};
let geminiApiAvailable = true;
const queuedTexts = new Set();
const failedTexts = new Set();
let flushTimer = null;

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (parsed && typeof parsed === 'object') {
      geminiCache = parsed;
    }
  }
} catch {
  geminiCache = {};
}

function saveGeminiCache() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(geminiCache));
  } catch {
    // ignore quota errors
  }
}

const UNTRANSLATED_EXACT = new Set([
  'matched',
  'failed',
  'overridden',
  'fingerprint',
  'officer_override',
  'none',
  'HEAD',
  'PROXY',
  'FINGERPRINT_ENROLL',
  'FINGERPRINT_VERIFY_MATCH',
  'FINGERPRINT_VERIFY_FAIL',
  'FINGERPRINT_OVERRIDE',
  'FINGERPRINT_LOCKOUT'
]);

function isTranslatableEnglish(str) {
  if (!str || str.length < 2 || str.length > 250) return false;
  if (UNTRANSLATED_EXACT.has(str)) return false;
  // Must contain at least two ASCII letters and not already contain Ethiopic script
  if (/[\u1200-\u137F]/.test(str)) return false;
  if (!/[A-Za-z]{2,}/.test(str)) return false;
  // Skip codes/identifiers like ORD-2026-0001, NSZ-W01, LTR-..., TN-..., FP-...
  if (/^(ORD|NSZ|LTR|TN|RC|REV|REF|ETH|FP)-/i.test(str)) return false;
  // Skip pure emails or URLs
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str) || /^https?:\/\//i.test(str)) return false;
  return true;
}

function flushGeminiQueue() {
  if (flushTimer || currentLang !== 'am' || queuedTexts.size === 0 || !geminiApiAvailable) return;

  flushTimer = setTimeout(async () => {
    flushTimer = null;
    if (currentLang !== 'am' || queuedTexts.size === 0 || !geminiApiAvailable) return;

    const batch = Array.from(queuedTexts).slice(0, 60);
    batch.forEach((t) => queuedTexts.delete(t));

    try {
      const res = await api.post('/translate', { texts: batch, targetLang: 'am' });
      const payload = res.data?.data || {};
      if (payload.configured === false) {
        geminiApiAvailable = false;
        return;
      }
      const translations = payload.translations || {};
      let updated = false;
      for (const [src, dst] of Object.entries(translations)) {
        if (typeof dst === 'string' && dst.trim()) {
          geminiCache[src] = dst.trim();
          updated = true;
        }
      }
      batch.forEach((src) => {
        if (!Object.prototype.hasOwnProperty.call(geminiCache, src)) {
          failedTexts.add(src);
        }
      });
      if (updated) {
        saveGeminiCache();
        if (currentLang === 'am' && typeof document !== 'undefined') {
          if (observer) observer.disconnect();
          walkAndTranslate(document.body);
          if (observer) {
            observer.observe(document.body, {
              childList: true,
              subtree: true,
              characterData: true
            });
          }
        }
      }
    } catch {
      batch.forEach((t) => failedTexts.add(t));
    }

    if (queuedTexts.size > 0 && currentLang === 'am' && geminiApiAvailable) {
      flushGeminiQueue();
    }
  }, 80);
}

function scheduleGeminiBatch(text) {
  if (!geminiApiAvailable || currentLang !== 'am') return;
  const trimmed = text.trim();
  if (!isTranslatableEnglish(trimmed)) return;
  if (
    Object.prototype.hasOwnProperty.call(geminiCache, trimmed) ||
    failedTexts.has(trimmed) ||
    queuedTexts.has(trimmed)
  ) {
    return;
  }

  queuedTexts.add(trimmed);
  flushGeminiQueue();
}

function translateString(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (Object.prototype.hasOwnProperty.call(geminiCache, trimmed)) {
    return text.replace(trimmed, geminiCache[trimmed]);
  }

  if (Object.prototype.hasOwnProperty.call(EN_TO_AM, trimmed)) {
    const am = EN_TO_AM[trimmed];
    return text.replace(trimmed, am);
  }

  for (const [regex, replacement] of DYNAMIC_PATTERNS) {
    if (regex.test(trimmed)) {
      return text.replace(trimmed, trimmed.replace(regex, replacement));
    }
  }

  scheduleGeminiBatch(trimmed);
  return null;
}

function shouldSkipNode(node) {
  let parent = node.parentElement;
  while (parent) {
    if (
      SKIP_TAGS.has(parent.tagName) ||
      parent.hasAttribute('data-no-translate') ||
      parent.classList?.contains('lang-text')
    ) {
      return true;
    }
    parent = parent.parentElement;
  }
  return false;
}

function processTextNode(node) {
  if (shouldSkipNode(node)) return;
  const val = node.nodeValue;
  if (!val || !val.trim()) return;

  if (currentLang === 'am') {
    if (lastTranslatedMap.get(node) === val) return;
    const sourceText = val;
    const translated = translateString(sourceText);
    if (translated && translated !== val) {
      originalTextMap.set(node, val);
      lastTranslatedMap.set(node, translated);
      node.nodeValue = translated;
    } else {
      originalTextMap.delete(node);
      lastTranslatedMap.delete(node);
    }
  } else {
    const savedOrig = originalTextMap.get(node);
    const lastTr = lastTranslatedMap.get(node);
    if (savedOrig !== undefined && val === lastTr && val !== savedOrig) {
      node.nodeValue = savedOrig;
    }
    originalTextMap.delete(node);
    lastTranslatedMap.delete(node);
  }
}

function processElementAttrs(el) {
  if (
    !el ||
    el.nodeType !== 1 ||
    SKIP_TAGS.has(el.tagName) ||
    el.hasAttribute('data-no-translate') ||
    el.classList?.contains('lang-text')
  ) {
    return;
  }
  let attrStore = originalAttrMap.get(el);
  let lastAttrStore = lastTranslatedAttrMap.get(el);

  for (const attr of TRANSLATED_ATTRS) {
    const val = el.getAttribute(attr);
    if (!val || !val.trim()) continue;

    if (currentLang === 'am') {
      if (lastAttrStore && lastAttrStore[attr] === val) continue;
      const translated = translateString(val);
      if (translated && translated !== val) {
        if (!attrStore) {
          attrStore = {};
          originalAttrMap.set(el, attrStore);
        }
        if (!lastAttrStore) {
          lastAttrStore = {};
          lastTranslatedAttrMap.set(el, lastAttrStore);
        }
        attrStore[attr] = val;
        lastAttrStore[attr] = translated;
        el.setAttribute(attr, translated);
      }
    } else {
      if (attrStore && attrStore[attr] !== undefined && lastAttrStore && val === lastAttrStore[attr] && val !== attrStore[attr]) {
        el.setAttribute(attr, attrStore[attr]);
      }
      if (attrStore) delete attrStore[attr];
      if (lastAttrStore) delete lastAttrStore[attr];
    }
  }
}

function walkAndTranslate(root) {
  if (!root) return;
  if (root.nodeType === 3) {
    processTextNode(root);
    return;
  }
  if (root.nodeType === 1) {
    processElementAttrs(root);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === 3) {
      processTextNode(node);
    } else if (node.nodeType === 1) {
      processElementAttrs(node);
    }
    node = walker.nextNode();
  }
}

export function setDomTranslationLanguage(lng) {
  currentLang = lng === 'am' ? 'am' : 'en';
  if (currentLang === 'am') {
    failedTexts.clear();
  } else {
    queuedTexts.clear();
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }
  if (typeof document === 'undefined') return;

  document.documentElement.lang = currentLang;

  // Pause observer while mutating to prevent feedback loops
  if (observer) observer.disconnect();
  walkAndTranslate(document.body);

  if (!observer) {
    observer = new MutationObserver((mutations) => {
      if (currentLang !== 'am') return;
      observer.disconnect();
      for (const m of mutations) {
        if (m.type === 'characterData') {
          processTextNode(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => walkAndTranslate(n));
        }
      }
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    });
  }

  if (currentLang === 'am') {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }
}
