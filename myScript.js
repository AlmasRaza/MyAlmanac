var dtr = Math.PI/180;

// Main function
function Main()
{
window.status = "Calculating...   Please wait.";
ReadData();
TimeMeasures();
Nutation();
Aries();
Sun();
Moon();
Polaris();
MoonPhase();
Weekday();
NewMoon(); 
Output();
window.status = "Done.";
}


//Auxiliary functions

//Sine of angles in degrees
function sind(x)
{
return Math.sin(dtr*x);
}

//Cosine of angles in degrees
function cosd(x)
{
return Math.cos(dtr*x);
}

//Tangent of angles in degrees
function tand(x)
{
return Math.tan(dtr*x);
}

//Normalize large angles
//function norm_360_deg(x)
//{
//while (x<0) {
//x+=360;
//}
//return x%360;
//}

function norm_360_deg(x) {
  var r = x % 360;
  return r < 0 ? r + 360 : r;
}
function norm_180_deg(x) {
  var r = x % 360;
  if (r < 0) r += 360;
  if (r > 180) r -= 360;
  return r === 0 ? 0 : r;
}


//اضافی فنکشنز کا آغاز
// ================= نقطۂ راس، بُعدِ سمتی اور انکسارِ نور =================
var _zenithTargetBody = 'sun';
var TrueRefr = 0;
var AppRefr = 0;
// 1. انکسارِ مرئی (Apparent Refraction - Bennett): جب مرئی بُعدِ سمتی z معلوم ہو
const calcAppRefr = (t, p, z) => {
  if (!Number.isFinite(z) || z < 0 || z > 92) return 0;
  var r = ((p * 283) / (1010 * (273 + t))) * tand(z - 7.31 / (94.4 - z)) / 60;
  return (Number.isFinite(r) && r > 0) ? r : 0;
};

// 2. انکسارِ حقیقی (True Refraction - Sæmundsson): جب حقیقی بُعدِ سمتی z معلوم ہو
const calcTrueRefr = (t, p, z) => {
  if (!Number.isFinite(z) || z < 0 || z > 92) return 0;
  var r = ((p * 283) / (1010 * (273 + t))) * 1.02 * tand(z - 10.3 / (95.11 - z)) / 60;
  return (Number.isFinite(r) && r > 0) ? r : 0;
};

// 3. نقطۂ راس (طول و عرض کے ملاپ) سے سورج یا چاند کا بُعدِ سمتی
function CalcZenithDistance(body) {
  var parsed = (typeof window.getParsedInputs === 'function') ? window.getParsedInputs() : null;
  var lat = (parsed && Number.isFinite(parsed.latitude)) ? parsed.latitude : 0;
  var lon = (parsed && Number.isFinite(parsed.longitude)) ? parsed.longitude : 0;

  var gha = (body === 'moon')
    ? (typeof GHAmoon !== 'undefined' ? GHAmoon : NaN)
    : (typeof GHAsun !== 'undefined' ? GHAsun : NaN);
  var dec = (body === 'moon')
    ? (typeof DECmoon !== 'undefined' ? DECmoon : NaN)
    : (typeof DECsun !== 'undefined' ? DECsun : NaN);

  if (!Number.isFinite(gha) || !Number.isFinite(dec)) return NaN;

  // مقامی زاویۂ ساعت (مشرقی طول مثبت)
  var lha = norm_360_deg(gha + lon);
  var cosZ = sind(lat) * sind(dec) + cosd(lat) * cosd(dec) * cosd(lha);
  if (cosZ > 1) cosZ = 1;
  if (cosZ < -1) cosZ = -1;

  return Math.acos(cosZ) / dtr;
}

// 4. انکسارِ حقیقی و مرئی کا حساب اور آؤٹ پٹ فیلڈز میں اندراج
function CalcRefraction() {
  var zenEl = document.getElementById('in-zenith');
  var tempEl = document.getElementById('in-tempc');
  var presEl = document.getElementById('in-mbar');
  var heightEl = document.getElementById('in-height');

  var zVal = (zenEl && typeof window.parseAnyAngleToDeg === 'function')
    ? window.parseAnyAngleToDeg(zenEl.value)
    : (zenEl ? parseFloat(zenEl.value) : NaN);

  var outTrue = (document.OutForm && document.OutForm.TrueRefr)
    ? document.OutForm.TrueRefr
    : document.getElementById('out-TrueRefr');
  var outApp = (document.OutForm && document.OutForm.AppRefr)
    ? document.OutForm.AppRefr
    : document.getElementById('out-AppRefr');

  if (!Number.isFinite(zVal)) {
    if (outTrue) { outTrue.value = ''; delete outTrue.dataset.rawDeg; }
    if (outApp) { outApp.value = ''; delete outApp.dataset.rawDeg; }
    return;
  }

  var T = (tempEl && tempEl.value.trim() !== '' && typeof window.evalMathExpr === 'function')
    ? window.evalMathExpr(tempEl.value)
    : 12.714;
  if (!Number.isFinite(T)) T = 12.714;

  var hMeters = 0;
  if (heightEl && heightEl.value.trim() !== '') {
    var u = (typeof window.getElevationUnit === 'function') ? window.getElevationUnit() : 'ft';
    hMeters = (typeof window.getElevationInMeters === 'function')
      ? window.getElevationInMeters(heightEl.value, u)
      : parseFloat(heightEl.value);
    if (!Number.isFinite(hMeters)) hMeters = 0;
  }

  // اگر پریشر درج نہ ہو تو بلندی سے معیاری فضائی دباؤ نکالیں
  var P = NaN;
  if (presEl && presEl.value.trim() !== '' && typeof window.evalMathExpr === 'function') {
    P = window.evalMathExpr(presEl.value);
  }
  if (!Number.isFinite(P)) {
    P = 1013.25 * Math.pow(Math.max(0.01, 1 - 2.25577e-5 * hMeters), 5.25588);
  }

  // بلندی کے باعث انحطاطِ افق (Dip) کی تصحیح
  var dipDeg = hMeters > 0 ? (1.76 * Math.sqrt(hMeters)) / 60 : 0;
  var zEff = zVal - dipDeg;

  TrueRefr = calcTrueRefr(T, P, zEff);
  AppRefr = calcAppRefr(T, P, zEff);

  if (outTrue) {
    delete outTrue.dataset.rawDeg;
    outTrue.value = TrueRefr;
  }
  if (outApp) {
    delete outApp.dataset.rawDeg;
    outApp.value = AppRefr;
  }

  if (typeof window.captureAndFormatOutputs === 'function') {
    window.captureAndFormatOutputs(true);
  }
}

// 5. بُعدِ سمتی کے بٹن کا عمل (سورج / چاند باری باری)
function GetZenithAction(btnEl) {
  if (typeof window.runMain === 'function') {
    window.runMain();
  }

  var body = _zenithTargetBody;
  var z = CalcZenithDistance(body);
  var zenEl = document.getElementById('in-zenith');

  if (!Number.isFinite(z) || !zenEl) {
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast('پہلے درست تاریخ، وقت اور طول و عرض درج کریں');
    }
    return;
  }

  zenEl.value = (typeof window.formatAngleValue === 'function')
    ? window.formatAngleValue(z, 3, 6)
    : z.toFixed(6);

  CalcRefraction();

  var label = (body === 'sun') ? 'سورج' : 'چاند';
  if (typeof window.showYellowToast === 'function') {
    window.showYellowToast('بُعدِ سمتی (' + label + '): ' + zenEl.value);
  }

  // اگلے کلک کے لیے سورج ↔ چاند تبدیل کریں
  _zenithTargetBody = (body === 'sun') ? 'moon' : 'sun';
  if (btnEl) {
    btnEl.textContent = (_zenithTargetBody === 'sun') ? 'Sun' : 'Moon';
  }
}
//اضافی فنکشنز کا اختتام




// Input data conversion
function ReadData()
{
with(document)
	{
	if(InForm.year.value == "") alert("Missing year! Restart calculation.");
		else year = eval(InForm.year.value);	
	if(InForm.month.value == "")  alert("Missing month! Restart calculation.");
		else month = eval(InForm.month.value);
	if(month < 1 || month > 12) alert("Month out of range! Restart calculation.");
	if(InForm.day.value == "") alert("Missing day! Restart calculation.");
		else day = eval(InForm.day.value);
	if(day < 1 || day > 31) alert("Day out of range! Restart calculation.");	
	var schj=0;
	if(year/4-Math.floor(year/4) == 0) schj=1;
	if(year/100-Math.floor(year/100) == 0) schj=0;
	if(year/400-Math.floor(year/400) == 0) schj=1;
	if(month == 2 && day > 28 && schj == 0) alert("February has only 28 days! Restart calculation.");
	if(month == 2 && day > 29 && schj == 1) alert("February has only 29 days in a leap year! Restart calculation."); 
	if(month == 4 && day > 30) alert("April has only 30 days! Restart calculation.");
	if(month == 6 && day > 30) alert("June has only 30 days! Restart calculation.");
	if(month == 9 && day > 30) alert("September has only 30 days! Restart calculation.");
	if(month == 11 && day > 30) alert("November has only 30 days! Restart calculation.");
	if(InForm.hour.value == "") var hour = 0;
		else var hour = eval(InForm.hour.value);
	if(InForm.minute.value == "") var minute = 0;
		else var minute = eval(InForm.minute.value);
	if(InForm.second.value == "") var second = 0;
		else var second = eval(InForm.second.value);
	dayfraction = (hour + minute/60 + second/3600)/24;
	if(dayfraction < 0 || dayfraction > 1) alert("Time out of range! Restart calculation.");
	if(InForm.delta.value == "") deltaT = 0;
		else deltaT = eval(InForm.delta.value);
	}
}


// Calculating Julian date, century, and millennium
function TimeMeasures()
{
with(Math)
	{
	/*
	 * ================= جولین اور گریگورین کیلنڈر کا فرق، تفاوت اور معیار =================
	 * 1. معیاری حدِ نفاذ:
	 *    متفقہ فلکیاتی معیار کے مطابق گریگورین کیلنڈر کا نفاذ جمعہ، 15 اکتوبر 1582ء
	 *    نصف شب (00:00:00 UT، یعنی JD = 2299160.5) سے ہوا۔
	 *
	 * 2. 10 دن کا تفاوت:
	 *    نفاذ کے وقت جولین اور گریگورین کیلنڈر کے درمیان پورے 10 دن کا فرق تھا؛
	 *    آخری جولین تاریخ جمعرات 4 اکتوبر 1582ء (23:59:59) تھی، جس کے فوراً بعد
	 *    جمعہ 15 اکتوبر 1582ء (00:00:00) آئی (5 تا 14 اکتوبر حذف کر دیے گئے، ایامِ ہفتہ کا تسلسل برقرار رہا)۔
	 *
	 * 3. حسابی فرق (تصحیحِ صدی B):
	 *    - گریگورین کیلنڈر (1582-10-15 نصف شب اور اس کے بعد):
	 *      ہر 400 سال میں 3 لیپ سال کم ہوتے ہیں، اس لیے تصحیح B = 2 - A + floor(A/4) لگتی ہے
	 *      (جہاں A = floor(year/100))۔
	 *    - جولین کیلنڈر (1582-10-15 سے قبل تمام ادوار، بشمول منفی سال):
	 *      ہر چوتھا سال بلا استثنا لیپ ہوتا ہے، اس لیے کوئی صد سالہ تصحیح نہیں لگتی (B = 0)۔
	 * ====================================================================================
	 */

	// 15 اکتوبر 1582ء نصف شب (00:00:00) سے گریگورین، اس سے قبل جولین
	var isGregorian = (year > 1582) || (year == 1582 && (month > 10 || (month == 10 && day >= 15)));

	// Julian day (UT1)
	if (month <= 2) { year -= 1; month += 12; }
	var A = floor(year / 100);
	var B = isGregorian ? (2 - A + floor(A / 4)) : 0;

	JD0h = floor(365.25 * (year + 4716)) + floor(30.6001 * (month + 1)) + day + B - 1524.5;
	JD = JD0h + dayfraction;

	// Julian centuries (GMT / UT1) since 2000 January 0.5
	T = (JD - 2451545) / 36525;
	T2 = T * T;
	T3 = T * T2;
	T4 = T * T3;
	T5 = T * T4;

	// Julian ephemeris day (TDT / TT)
	JDE = JD + deltaT / 86400;

	// Julian centuries (TDT / TT) from 2000 January 0.5
	TE = (JDE - 2451545) / 36525;
	TE2 = TE * TE;
	TE3 = TE * TE2;
	TE4 = TE * TE3;
	TE5 = TE * TE4;

	// Julian millenniums (TDT / TT) from 2000 January 0.5
	Tau = 0.1 * TE;
	Tau2 = Tau * Tau;
	Tau3 = Tau * Tau2;
	Tau4 = Tau * Tau3;
	Tau5 = Tau * Tau4;
	}
}



//Nutation, obliquity of the ecliptic
function Nutation()
{
  //IAU 1980 nutation theory:
  
  //Mean anomaly of the moon
  var Mm = 134.962981389+198.867398056*TE+norm_360_deg(477000*TE)+0.008697222222*TE2+TE3/56250;
  
  //Mean anomaly of the sun
  var M = 357.527723333+359.05034*TE+norm_360_deg(35640*TE)-0.0001602777778*TE2-TE3/300000;
  
  //Mean distance of the moon from the ascending node
  var F = 93.271910277+82.017538055*TE+norm_360_deg(483120*TE)-0.0036825*TE2+TE3/327272.7273;
  
  //Mean elongation of the moon
  var D = 297.850363055+307.11148*TE+norm_360_deg(444960*TE)-0.001914166667*TE2+TE3/189473.6842;
   
  //Longitude of the ascending node of the moon
  var omega = 125.044522222-134.136260833*TE-norm_360_deg(1800*TE)+0.002070833333*TE2+TE3/450000;

  //Periodic terms for nutation
  var nut = new Array(106);
  nut[0]  = " 0 0 0 0 1-171996-174.2 92025 8.9 ";     
  nut[1]  = " 0 0 2-2 2 -13187  -1.6  5736-3.1 ";     
  nut[2]  = " 0 0 2 0 2  -2274  -0.2   977-0.5 ";     
  nut[3]  = " 0 0 0 0 2   2062   0.2  -895 0.5 ";     
  nut[4]  = " 0-1 0 0 0  -1426   3.4    54-0.1 ";     
  nut[5]  = " 1 0 0 0 0    712   0.1    -7 0.0 ";     
  nut[6]  = " 0 1 2-2 2   -517   1.2   224-0.6 ";     
  nut[7]  = " 0 0 2 0 1   -386  -0.4   200 0.0 ";     
  nut[8]  = " 1 0 2 0 2   -301   0.0   129-0.1 ";     
  nut[9]  = " 0-1 2-2 2    217  -0.5   -95 0.3 ";     
  nut[10] = "-1 0 0 2 0    158   0.0    -1 0.0 ";     
  nut[11] = " 0 0 2-2 1    129   0.1   -70 0.0 ";     
  nut[12] = "-1 0 2 0 2    123   0.0   -53 0.0 ";     
  nut[13] = " 1 0 0 0 1     63   0.1   -33 0.0 ";     
  nut[14] = " 0 0 0 2 0     63   0.0    -2 0.0 ";     
  nut[15] = "-1 0 2 2 2    -59   0.0    26 0.0 ";     
  nut[16] = "-1 0 0 0 1    -58  -0.1    32 0.0 ";     
  nut[17] = " 1 0 2 0 1    -51   0.0    27 0.0 ";     
  nut[18] = "-2 0 0 2 0    -48   0.0     1 0.0 ";     
  nut[19] = "-2 0 2 0 1     46   0.0   -24 0.0 ";    
  nut[20] = " 0 0 2 2 2    -38   0.0    16 0.0 ";     
  nut[21] = " 2 0 2 0 2    -31   0.0    13 0.0 ";     
  nut[22] = " 2 0 0 0 0     29   0.0    -1 0.0 ";     
  nut[23] = " 1 0 2-2 2     29   0.0   -12 0.0 ";     
  nut[24] = " 0 0 2 0 0     26   0.0    -1 0.0 ";     
  nut[25] = " 0 0 2-2 0    -22   0.0     0 0.0 ";     
  nut[26] = "-1 0 2 0 1     21   0.0   -10 0.0 ";     
  nut[27] = " 0 2 0 0 0     17  -0.1     0 0.0 ";     
  nut[28] = " 0 2 2-2 2    -16   0.1     7 0.0 ";     
  nut[29] = "-1 0 0 2 1     16   0.0    -8 0.0 ";     
  nut[30] = " 0 1 0 0 1    -15   0.0     9 0.0 ";     
  nut[31] = " 1 0 0-2 1    -13   0.0     7 0.0 ";     
  nut[32] = " 0-1 0 0 1    -12   0.0     6 0.0 ";     
  nut[33] = " 2 0-2 0 0     11   0.0     0 0.0 ";     
  nut[34] = "-1 0 2 2 1    -10   0.0     5 0.0 ";     
  nut[35] = " 1 0 2 2 2     -8   0.0     3 0.0 ";     
  nut[36] = " 0-1 2 0 2     -7   0.0     3 0.0 ";     
  nut[37] = " 0 0 2 2 1     -7   0.0     3 0.0 ";     
  nut[38] = " 1 1 0-2 0     -7   0.0     0 0.0 ";     
  nut[39] = " 0 1 2 0 2      7   0.0    -3 0.0 ";     
  nut[40] = "-2 0 0 2 1     -6   0.0     3 0.0 ";     
  nut[41] = " 0 0 0 2 1     -6   0.0     3 0.0 ";     
  nut[42] = " 2 0 2-2 2      6   0.0    -3 0.0 ";     
  nut[43] = " 1 0 0 2 0      6   0.0     0 0.0 ";     
  nut[44] = " 1 0 2-2 1      6   0.0    -3 0.0 ";     
  nut[45] = " 0 0 0-2 1     -5   0.0     3 0.0 ";     
  nut[46] = " 0-1 2-2 1     -5   0.0     3 0.0 ";     
  nut[47] = " 2 0 2 0 1     -5   0.0     3 0.0 ";     
  nut[48] = " 1-1 0 0 0      5   0.0     0 0.0 ";     
  nut[49] = " 1 0 0-1 0     -4   0.0     0 0.0 ";     
  nut[50] = " 0 0 0 1 0     -4   0.0     0 0.0 ";     
  nut[51] = " 0 1 0-2 0     -4   0.0     0 0.0 ";     
  nut[52] = " 1 0-2 0 0      4   0.0     0 0.0 ";     
  nut[53] = " 2 0 0-2 1      4   0.0    -2 0.0 ";     
  nut[54] = " 0 1 2-2 1      4   0.0    -2 0.0 ";     
  nut[55] = " 1 1 0 0 0     -3   0.0     0 0.0 ";     
  nut[56] = " 1-1 0-1 0     -3   0.0     0 0.0 ";     
  nut[57] = "-1-1 2 2 2     -3   0.0     1 0.0 ";     
  nut[58] = " 0-1 2 2 2     -3   0.0     1 0.0 ";     
  nut[59] = " 1-1 2 0 2     -3   0.0     1 0.0 ";     
  nut[60] = " 3 0 2 0 2     -3   0.0     1 0.0 ";     
  nut[61] = "-2 0 2 0 2     -3   0.0     1 0.0 ";     
  nut[62] = " 1 0 2 0 0      3   0.0     0 0.0 ";     
  nut[63] = "-1 0 2 4 2     -2   0.0     1 0.0 ";     
  nut[64] = " 1 0 0 0 2     -2   0.0     1 0.0 ";     
  nut[65] = "-1 0 2-2 1     -2   0.0     1 0.0 ";     
  nut[66] = " 0-2 2-2 1     -2   0.0     1 0.0 ";     
  nut[67] = "-2 0 0 0 1     -2   0.0     1 0.0 ";     
  nut[68] = " 2 0 0 0 1      2   0.0    -1 0.0 ";     
  nut[69] = " 3 0 0 0 0      2   0.0     0 0.0 ";     
  nut[70] = " 1 1 2 0 2      2   0.0    -1 0.0 ";     
  nut[71] = " 0 0 2 1 2      2   0.0    -1 0.0 ";     
  nut[72] = " 1 0 0 2 1     -1   0.0     0 0.0 ";     
  nut[73] = " 1 0 2 2 1     -1   0.0     1 0.0 ";     
  nut[74] = " 1 1 0-2 1     -1   0.0     0 0.0 ";     
  nut[75] = " 0 1 0 2 0     -1   0.0     0 0.0 ";    
  nut[76] = " 0 1 2-2 0     -1   0.0     0 0.0 ";     
  nut[77] = " 0 1-2 2 0     -1   0.0     0 0.0 ";     
  nut[78] = " 1 0-2 2 0     -1   0.0     0 0.0 ";     
  nut[79] = " 1 0-2-2 0     -1   0.0     0 0.0 ";     
  nut[80] = " 1 0 2-2 0     -1   0.0     0 0.0 ";     
  nut[81] = " 1 0 0-4 0     -1   0.0     0 0.0 ";     
  nut[82] = " 2 0 0-4 0     -1   0.0     0 0.0 ";     
  nut[83] = " 0 0 2 4 2     -1   0.0     0 0.0 ";     
  nut[84] = " 0 0 2-1 2     -1   0.0     0 0.0 ";     
  nut[85] = "-2 0 2 4 2     -1   0.0     1 0.0 ";     
  nut[86] = " 2 0 2 2 2     -1   0.0     0 0.0 ";     
  nut[87] = " 0-1 2 0 1     -1   0.0     0 0.0 ";    
  nut[88] = " 0 0-2 0 1     -1   0.0     0 0.0 ";     
  nut[89] = " 0 0 4-2 2      1   0.0     0 0.0 ";     
  nut[90] = " 0 1 0 0 2      1   0.0     0 0.0 ";     
  nut[91] = " 1 1 2-2 2      1   0.0    -1 0.0 ";     
  nut[92] = " 3 0 2-2 2      1   0.0     0 0.0 ";     
  nut[93] = "-2 0 2 2 2      1   0.0    -1 0.0 ";     
  nut[94] = "-1 0 0 0 2      1   0.0    -1 0.0 ";     
  nut[95] = " 0 0-2 2 1      1   0.0     0 0.0 ";     
  nut[96] = " 0 1 2 0 1      1   0.0     0 0.0 ";     
  nut[97] = "-1 0 4 0 2      1   0.0     0 0.0 ";     
  nut[98] = " 2 1 0-2 0      1   0.0     0 0.0 ";     
  nut[99] = " 2 0 0 2 0      1   0.0     0 0.0 ";     
  nut[100]= " 2 0 2-2 1      1   0.0    -1 0.0 ";     
  nut[101]= " 2 0-2 0 1      1   0.0     0 0.0 ";     
  nut[102]= " 1-1 0-2 0      1   0.0     0 0.0 ";     
  nut[103]= "-1 0 0 1 1      1   0.0     0 0.0 ";     
  nut[104]= "-1-1 0 2 1      1   0.0     0 0.0 ";     
  nut[105]= " 0 1 0 1 0      1   0.0     0 0.0 ";  
      
   //Reading periodic terms
   var fMm, fM, fF, fD, f_omega, dp=0, de=0;
   
   for (x=0; x<105; x++)
   {
      fMm = eval(nut[x].substring(0,2));
      fM = eval(nut[x].substring(2,4));
      fF = eval(nut[x].substring(4,6));
      fD = eval(nut[x].substring(6,8));
      f_omega = eval(nut[x].substring(8,10));
      dp += (eval(nut[x].substring(10,17))+TE*eval(nut[x].substring(17,23)))*sind(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega);
      de   += (eval(nut[x].substring(23,29))+TE*eval(nut[x].substring(29,33)))*cosd(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega);
   }
   
   //Corrections (Herring, 1987)
   /*
   var corr = new Array(4);
   corr[0] = " 0 0 0 0 1-725 417 213 224 ";
   corr[1] = " 0 1 0 0 0 523  61 208 -24 ";
   corr[2] = " 0 0 2-2 2 102-118 -41 -47 ";
   corr[3] = " 0 0 2 0 2 -81   0  32   0 ";
   
   for (x=0; x<4; x++)
   {
      fMm = eval(corr[x].substring(0,2));
      fM = eval(corr[x].substring(2,4));
      fF = eval(corr[x].substring(4,6));
      fD = eval(corr[x].substring(6,8));
      f_omega = eval(corr[x].substring(8,10));
      dp += 0.1*(eval(corr[x].substring(10,14))*sind(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega)+eval(corr[x].substring(14,18))*cosd(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega));
      de += 0.1*(eval(corr[x].substring(18,22))*cosd(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega)+eval(corr[x].substring(22,26))*sind(fD*D+fM*M+fMm*Mm+fF*F+f_omega*omega));
   }
   */
      
   //Nutation in longitude
   delta_psi = dp/36000000;
   
   //Nutation in obliquity
   delta_eps = de/36000000;
   
   //Mean obliquity of the ecliptic
   eps0 = (84381.448-46.815*TE-0.00059*TE2+0.001813*TE3)/3600;
   
   //True obliquity of the ecliptic
   eps = eps0+delta_eps;
}


//GHA Aries, GAST, GMST, equation of the equinoxes
function Aries()
{
//Mean GHA Aries
var GHAAmean = norm_360_deg(280.46061837+ 360.98564736629*(JD-2451545)+0.000387933*T2-T3/38710000);

//GMST
SidTm = GHAAmean;

//True GHA Aries
GHAAtrue = norm_360_deg(GHAAmean+delta_psi*cosd(eps));

//GAST
SidTa = GHAAtrue;

//Equation of the equinoxes
EoE = 240*delta_psi*cosd(eps);
EoEout = Math.round(1000*EoE)/1000;
EoEout = EoEout+"s";
}


//Calculations for the sun
function Sun()
{
with(Math)
	{
	//Periodic terms for the sun

	//Longitude
	var L0=175347046;
	L0+=3341656*cos(4.6692568+6283.0758500*Tau);
	L0+=34894*cos(4.62610+12566.15170*Tau);
	L0+=3497*cos(2.7441+5753.3849*Tau);
	L0+=3418*cos(2.8289+3.5231*Tau);
	L0+=3136*cos(3.6277+77713.7715*Tau);
	L0+=2676*cos(4.4181+7860.4194*Tau);
	L0+=2343*cos(6.1352+3930.2097*Tau);
	L0+=1324*cos(0.7425+11506.7698*Tau);
	L0+=1273*cos(2.0371+529.6910*Tau);

	L0+=1199*cos(1.1096+1577.3435*Tau);
	L0+=990*cos(5.233+5884.927*Tau);
	L0+=902*cos(2.045+26.298*Tau);
	L0+=857*cos(3.508+398.149*Tau);
	L0+=780*cos(1.179+5223.694*Tau);
	L0+=753*cos(2.533+5507.553*Tau);
	L0+=505*cos(4.583+18849.228*Tau);
	L0+=492*cos(4.205+775.523*Tau);
	L0+=357*cos(2.920+0.067*Tau);
	L0+=317*cos(5.849+11790.629*Tau);

	L0+=284*cos(1.899+796.298*Tau);
	L0+=271*cos(0.315+10977.079*Tau);
	L0+=243*cos(0.345+5486.778*Tau);
	L0+=206*cos(4.806+2544.314*Tau);
	L0+=205*cos(1.869+5573.143*Tau);
	L0+=202*cos(2.458+6069.777*Tau);
	L0+=156*cos(0.833+213.299*Tau);
	L0+=132*cos(3.411+2942.463*Tau);
	L0+=126*cos(1.083+20.775*Tau);
	L0+=115*cos(0.645+0.980*Tau);

	L0+=103*cos(0.636+4694.003*Tau);
	L0+=102*cos(0.976+15720.839*Tau);
	L0+=102*cos(4.267+7.114*Tau);
	L0+=99*cos(6.21+2146.17*Tau);
	L0+=98*cos(0.68+155.42*Tau);
	L0+=86*cos(5.98+161000.69*Tau);
	L0+=85*cos(1.30+6275.96*Tau);
	L0+=85*cos(3.67+71430.70*Tau);
	L0+=80*cos(1.81+17260.15*Tau);
	L0+=79*cos(3.04+12036.46*Tau);

	L0+=75*cos(1.76+5088.63*Tau);
	L0+=74*cos(3.50+3154.69*Tau);
	L0+=74*cos(4.68+801.82*Tau);
	L0+=70*cos(0.83+9437.76*Tau);
	L0+=62*cos(3.98+8827.39*Tau);
	L0+=61*cos(1.82+7084.90*Tau);
	L0+=57*cos(2.78+6286.60*Tau);
	L0+=56*cos(4.39+14143.50*Tau);
	L0+=56*cos(3.47+6279.55*Tau);
	L0+=52*cos(0.19+12139.55*Tau);

	L0+=52*cos(1.33+1748.02*Tau);
	L0+=51*cos(0.28+5856.48*Tau);
	L0+=49*cos(0.49+1194.45*Tau);
	L0+=41*cos(5.37+8429.24*Tau);
	L0+=41*cos(2.40+19651.05*Tau);
	L0+=39*cos(6.17+10447.39*Tau);
	L0+=37*cos(6.04+10213.29*Tau);
	L0+=37*cos(2.57+1059.38*Tau);
	L0+=36*cos(1.71+2352.87*Tau);
	L0+=36*cos(1.78+6812.77*Tau);

	L0+=33*cos(0.59+17789.85*Tau);
	L0+=30*cos(0.44+83996.85*Tau);
	L0+=30*cos(2.74+1349.87*Tau);
	L0+=25*cos(3.16+4690.48*Tau);

	
	var L1=628331966747;
	L1+=206059*cos(2.678235+6283.075850*Tau);
	L1+=4303*cos(2.6351+12566.1517*Tau);
	L1+=425*cos(1.590+3.523*Tau);
	L1+=119*cos(5.796+26.298*Tau);
	L1+=109*cos(2.966+1577.344*Tau);
	L1+=93*cos(2.59+18849.23*Tau);
	L1+=72*cos(1.14+529.69*Tau);
	L1+=68*cos(1.87+398.15*Tau);
	L1+=67*cos(4.41+5507.55*Tau);

	L1+=59*cos(2.89+5223.69*Tau);
	L1+=56*cos(2.17+155.42*Tau);
	L1+=45*cos(0.40+796.30*Tau);
	L1+=36*cos(0.47+775.52*Tau);
	L1+=29*cos(2.65+7.11*Tau);
	L1+=21*cos(5.34+0.98*Tau);
	L1+=19*cos(1.85+5486.78*Tau);
	L1+=19*cos(4.97+213.30*Tau);
	L1+=17*cos(2.99+6275.96*Tau);
	L1+=16*cos(0.03+2544.31*Tau);

	L1+=16*cos(1.43+2146.17*Tau);
	L1+=15*cos(1.21+10977.08*Tau);
	L1+=12*cos(2.83+1748.02*Tau);
	L1+=12*cos(3.26+5088.63*Tau);
	L1+=12*cos(5.27+1194.45*Tau);
	L1+=12*cos(2.08+4694.00*Tau);
	L1+=11*cos(0.77+553.57*Tau);
	L1+=10*cos(1.30+6286.60*Tau);
	L1+=10*cos(4.24+1349.87*Tau);
	L1+=9*cos(2.70+242.73*Tau);

	L1+=9*cos(5.64+951.72*Tau);
	L1+=8*cos(5.30+2352.87*Tau);
	L1+=6*cos(2.65+9437.76*Tau);
	L1+=6*cos(4.67+4690.48*Tau);

	
	var L2=52919;
	L2+=8720*cos(1.0721+6283.0758*Tau);
	L2+=309*cos(0.867+12566.152*Tau);
	L2+=27*cos(0.05+3.52*Tau);
	L2+=16*cos(5.19+26.30*Tau);
	L2+=16*cos(3.68+155.42*Tau);
	L2+=10*cos(0.76+18849.23*Tau);
	L2+=9*cos(2.06+77713.77*Tau);
	L2+=7*cos(0.83+775.52*Tau);
	L2+=5*cos(4.66+1577.34*Tau);

	L2+=4*cos(1.03+7.11*Tau);
	L2+=4*cos(3.44+5573.14*Tau);
	L2+=3*cos(5.14+796.30*Tau);
	L2+=3*cos(6.05+5507.55*Tau);
	L2+=3*cos(1.19+242.73*Tau);
	L2+=3*cos(6.12+529.69*Tau);
	L2+=3*cos(0.31+398.15*Tau);
	L2+=3*cos(2.28+553.57*Tau);
	L2+=2*cos(4.38+5223.69*Tau);
	L2+=2*cos(3.75+0.98*Tau);

	
	var L3=289*cos(5.844+6283.076*Tau);
	L3+=35;
	L3+=17*cos(5.49+12566.15*Tau);
	L3+=3*cos(5.20+155.42*Tau);
	L3+=1*cos(4.72+3.52*Tau);
	L3+=1*cos(5.30+18849.23*Tau);
	L3+=1*cos(5.97+242.73*Tau);

	
	var L4=114*cos(3.142);
	L4+=8*cos(4.13+6283.08*Tau);
	L4+=1*cos(3.84+12566.15*Tau);

		
	var L5 = 1*cos(3.14);
	
	//Mean longitude of the sun
	var Lsun_mean = norm_360_deg(280.4664567+360007.6982779*Tau+0.03032028*Tau2+Tau3/49931-Tau4/15299-Tau5/1988000);
	
	//Heliocentric longitude
	var Lhelioc = norm_360_deg((L0+L1*Tau+L2*Tau2+L3*Tau3+L4*Tau4+L5*Tau5)/1e8/dtr);
	
	//Geocentric longitude
	Lsun_true = norm_360_deg(Lhelioc+180-0.000025);
	
	//Latitude
	var B0=280*cos(3.199+84334.662*Tau);
	B0+=102*cos(5.422+5507.553*Tau);
	B0+=80*cos(3.88+5223.69*Tau);
	B0+=44*cos(3.70+2352.87*Tau);
	B0+=32*cos(4.00+1577.34*Tau);
	
	var B1=9*cos(3.90+5507.55*Tau);
	B1+=6*cos(1.73+5223.69*Tau);

	//Heliocentric latitude
	var B = (B0+B1*Tau)/1e8/dtr;
	
	//Geocentric latitude
	var beta = norm_360_deg(-B);
	
	//Corrections
	Lsun_prime = norm_360_deg(Lhelioc+180-1.397*TE-0.00031*TE2);
	
	beta = beta+0.000011*(cosd(Lsun_prime)-sind(Lsun_prime));


	//Distance earth-sun
	var R0=100013989;
	R0+=1670700*cos(3.0984635+6283.0758500*Tau);
	R0+=13956*cos(3.05525+12566.15170*Tau);
	R0+=3084*cos(5.1985+77713.7715*Tau);
	R0+=1628*cos(1.1739+5753.3849*Tau);
	R0+=1576*cos(2.8469+7860.4194*Tau);
	R0+=925*cos(5.453+11506.770*Tau);
	R0+=542*cos(4.564+3930.210*Tau);
	R0+=472*cos(3.661+5884.927*Tau);
	R0+=346*cos(0.964+5507.553*Tau);

	R0+=329*cos(5.900+5223.694*Tau);
	R0+=307*cos(0.299+5573.143*Tau);
	R0+=243*cos(4.273+11790.629*Tau);
	R0+=212*cos(5.847+1577.344*Tau);
	R0+=186*cos(5.022+10977.079*Tau);
	R0+=175*cos(3.012+18849.228*Tau);
	R0+=110*cos(5.055+5486.778*Tau);
	R0+=98*cos(0.89+6069.78*Tau);
	R0+=86*cos(5.69+15720.84*Tau);
	R0+=86*cos(1.27+161000.69*Tau);

	R0+=65*cos(0.27+17260.15*Tau);
	R0+=63*cos(0.92+529.69*Tau);
	R0+=57*cos(2.01+83996.85*Tau);
	R0+=56*cos(5.24+71430.70*Tau);
	R0+=49*cos(3.25+2544.31*Tau);
	R0+=47*cos(2.58+775.52*Tau);
	R0+=45*cos(5.54+9437.76*Tau);
	R0+=43*cos(6.01+6275.96*Tau);
	R0+=39*cos(5.36+4694.00*Tau);
	R0+=38*cos(2.39+8827.39*Tau);

	R0+=37*cos(0.83+19651.05*Tau);
	R0+=37*cos(4.90+12139.55*Tau);
	R0+=36*cos(1.67+12036.46*Tau);
	R0+=35*cos(1.84+2942.46*Tau);
	R0+=33*cos(0.24+7084.90*Tau);
	R0+=32*cos(0.18+5088.63*Tau);
	R0+=32*cos(1.78+398.15*Tau);
	R0+=28*cos(1.21+6286.60*Tau);
	R0+=28*cos(1.90+6279.55*Tau);
	R0+=26*cos(4.59+10447.39*Tau);

	
	var R1=103019*cos(1.107490+6283.075850*Tau);
	R1+=1721*cos(1.0644+12566.1517*Tau);
	R1+=702*cos(3.142);
	R1+=32*cos(1.02+18849.23*Tau);
	R1+=31*cos(2.84+5507.55*Tau);
	R1+=25*cos(1.32+5223.69*Tau);
	R1+=18*cos(1.42+1577.34*Tau);
	R1+=10*cos(5.91+10977.08*Tau);
	R1+=9*cos(1.42+6275.96*Tau);
	R1+=9*cos(0.27+5486.78*Tau);

	
	var R2=4359*cos(5.7846+6283.0758*Tau);
	R2+=124*cos(5.579+12566.152*Tau);
	R2+=12*cos(3.14);
	R2+=9*cos(3.63+77713.77*Tau);
	R2+=6*cos(1.87+5573.14*Tau);
	R2+=3*cos(5.47+18849.23*Tau);

	
	var R3=145*cos(4.273+6283.076*Tau);
	R3+=7*cos(3.92+12566.15*Tau);
	

	var R4 = 4*cos(2.56+6283.08*Tau);
	
	R = (R0+R1*Tau+R2*Tau2+R3*Tau3+R4*Tau4)/1e8;


	//Apparent longitude of the sun
	lambda = norm_360_deg(Lsun_true+delta_psi-0.005691611/R);
	
	//Right ascension of the sun, apparent
	RAsun = norm_360_deg(atan2((sind(lambda)*cosd(eps)-tand(beta)*sind(eps)),cosd(lambda))/dtr);
	
	//Sidereal hour angle of the sun, apparent
	SHAsun = 360-RAsun;

	//Declination of the sun, apparent 
	DECsun = asin(sind(beta)*cosd(eps)+cosd(beta)*sind(eps)*sind(lambda))/dtr;
	Dsun = DECsun;

	//GHA of the sun
	GHAsun = norm_360_deg(GHAAtrue-RAsun);
		
	//Semidiameter of the sun
	SDsun = 959.63/R;

	//Horizontal parallax of the sun
	HPsun = 8.794/R;

	//Equation of time
	//EOT = 4*(Lsun_mean-0.0057183-0.0008-RAsun+delta_psi*cosd(eps));
	EOT = 4*GHAsun+720-1440*dayfraction;
	if (EOT>20) EOT-=1440;
	if (EOT<-20) EOT+=1440;
	}
}


//Calculation of ephemerides for the moon
function Moon()
{
with (Math)
	{
	// Mean longitude of the moon
	Lmoon_mean = norm_360_deg(218.3164591+481267.88134236*TE-0.0013268*TE2+TE3/538841-TE4/65194000);

	//Mean elongation of the moon
	D = norm_360_deg(297.8502042+445267.1115168*TE-0.00163*TE2+TE3/545868-TE4/113065000);

	// Mean anomaly of the sun
	Msun_mean = norm_360_deg(357.5291092+35999.0502909*TE-0.0001536*TE2+TE3/24490000);

	//Mean anomaly of the moon
	Mmoon_mean = norm_360_deg(134.9634114+477198.8676313*TE+0.008997*TE2+TE3/69699-TE4/14712000);

	//Mean distance of the moon from her ascending node
	F = norm_360_deg(93.2720993+483202.0175273*TE-0.0034029*TE2-TE3/3526000+TE4/863310000);

	//Corrections
	A1 =119.75+131.849*TE;
	A1 = 360*(A1/360 - floor(A1/360));
	A2 = 53.09+479264.29*TE;
	A2 = 360*(A2/360 - floor(A2/360));
	A3 = 313.45+481266.484*TE;
	A3 = 360*(A3/360 - floor(A3/360));

	fE = 1-0.002516*TE-0.0000074*TE2;
	fE2 = fE*fE;

	
	//Periodic terms for the moon

	//Longitude and distance
	fD = new Array(60);
	fMms = new Array(60);
	fMmm = new Array(60);
	fF = new Array(60);
	coeffs = new Array(60);
	coeffc = new Array(60);

	fD[0]=0; fMms[0]=0; fMmm[0]=1; fF[0]=0; coeffs[0]=6288774; coeffc[0]=-20905355;
	fD[1]=2; fMms[1]=0; fMmm[1]=-1; fF[1]=0; coeffs[1]=1274027; coeffc[1]=-3699111;
	fD[2]=2; fMms[2]=0; fMmm[2]=0; fF[2]=0; coeffs[2]=658314; coeffc[2]=-2955968;
	fD[3]=0; fMms[3]=0; fMmm[3]=2; fF[3]=0; coeffs[3]=213618; coeffc[3]=-569925;
	fD[4]=0; fMms[4]=1; fMmm[4]=0; fF[4]=0; coeffs[4]=-185116; coeffc[4]=48888;
	fD[5]=0; fMms[5]=0; fMmm[5]=0; fF[5]=2; coeffs[5]=-114332; coeffc[5]=-3149;
	fD[6]=2; fMms[6]=0; fMmm[6]=-2; fF[6]=0; coeffs[6]=58793; coeffc[6]=246158;
	fD[7]=2; fMms[7]=-1; fMmm[7]=-1; fF[7]=0; coeffs[7]=57066; coeffc[7]=-152138;
	fD[8]=2; fMms[8]=0; fMmm[8]=1; fF[8]=0; coeffs[8]=53322; coeffc[8]=-170733;
	fD[9]=2; fMms[9]=-1; fMmm[9]=0; fF[9]=0; coeffs[9]=45758; coeffc[9]=-204586;

	fD[10]=0; fMms[10]=1; fMmm[10]=-1; fF[10]=0; coeffs[10]=-40923; coeffc[10]=-129620;
	fD[11]=1; fMms[11]=0; fMmm[11]=0; fF[11]=0; coeffs[11]=-34720; coeffc[11]=108743;
	fD[12]=0; fMms[12]=1; fMmm[12]=1; fF[12]=0; coeffs[12]=-30383; coeffc[12]=104755;
	fD[13]=2; fMms[13]=0; fMmm[13]=0; fF[13]=-2; coeffs[13]=15327; coeffc[13]=10321;
	fD[14]=0; fMms[14]=0; fMmm[14]=1; fF[14]=2; coeffs[14]=-12528; coeffc[14]=0;
	fD[15]=0; fMms[15]=0; fMmm[15]=1; fF[15]=-2; coeffs[15]=10980; coeffc[15]=79661;
	fD[16]=4; fMms[16]=0; fMmm[16]=-1; fF[16]=0; coeffs[16]=10675; coeffc[16]=-34782;
	fD[17]=0; fMms[17]=0; fMmm[17]=3; fF[17]=0; coeffs[17]=10034; coeffc[17]=-23210;
	fD[18]=4; fMms[18]=0; fMmm[18]=-2; fF[18]=0; coeffs[18]=8548; coeffc[18]=-21636;
	fD[19]=2; fMms[19]=1; fMmm[19]=-1; fF[19]=0; coeffs[19]=-7888; coeffc[19]=24208;

	fD[20]=2; fMms[20]=1; fMmm[20]=0; fF[20]=0; coeffs[20]=-6766; coeffc[20]=30824;
	fD[21]=1; fMms[21]=0; fMmm[21]=-1; fF[21]=0; coeffs[21]=-5163; coeffc[21]=-8379;
	fD[22]=1; fMms[22]=1; fMmm[22]=0; fF[22]=0; coeffs[22]=4987; coeffc[22]=-16675;
	fD[23]=2; fMms[23]=-1; fMmm[23]=1; fF[23]=0; coeffs[23]=4036; coeffc[23]=-12831;
	fD[24]=2; fMms[24]=0; fMmm[24]=2; fF[24]=0; coeffs[24]=3994; coeffc[24]=-10445;
	fD[25]=4; fMms[25]=0; fMmm[25]=0; fF[25]=0; coeffs[25]=3861; coeffc[25]=-11650;
	fD[26]=2; fMms[26]=0; fMmm[26]=-3; fF[26]=0; coeffs[26]=3665; coeffc[26]=14403;
	fD[27]=0; fMms[27]=1; fMmm[27]=-2; fF[27]=0; coeffs[27]=-2689; coeffc[27]=-7003;
	fD[28]=2; fMms[28]=0; fMmm[28]=-1; fF[28]=2; coeffs[28]=-2602; coeffc[28]=0;
	fD[29]=2; fMms[29]=-1; fMmm[29]=-2; fF[29]=0; coeffs[29]=2390; coeffc[29]=10056;

	fD[30]=1; fMms[30]=0; fMmm[30]=1; fF[30]=0; coeffs[30]=-2348; coeffc[30]=6322;
	fD[31]=2; fMms[31]=-2; fMmm[31]=0; fF[31]=0; coeffs[31]=2236; coeffc[31]=-9884;
	fD[32]=0; fMms[32]=1; fMmm[32]=2; fF[32]=0; coeffs[32]=-2120; coeffc[32]=5751;
	fD[33]=0; fMms[33]=2; fMmm[33]=0; fF[33]=0; coeffs[33]=-2069; coeffc[33]=0;
	fD[34]=2; fMms[34]=-2; fMmm[34]=-1; fF[34]=0; coeffs[34]=2048; coeffc[34]=-4950;
	fD[35]=2; fMms[35]=0; fMmm[35]=1; fF[35]=-2; coeffs[35]=-1773; coeffc[35]=4130;
	fD[36]=2; fMms[36]=0; fMmm[36]=0; fF[36]=2; coeffs[36]=-1595; coeffc[36]=0;
	fD[37]=4; fMms[37]=-1; fMmm[37]=-1; fF[37]=0; coeffs[37]=1215; coeffc[37]=-3958;
	fD[38]=0; fMms[38]=0; fMmm[38]=2; fF[38]=2; coeffs[38]=-1110; coeffc[38]=0;
	fD[39]=3; fMms[39]=0; fMmm[39]=-1; fF[39]=0; coeffs[39]=-892; coeffc[39]=3258;

	fD[40]=2; fMms[40]=1; fMmm[40]=1; fF[40]=0; coeffs[40]=-810; coeffc[40]=2616;
	fD[41]=4; fMms[41]=-1; fMmm[41]=-2; fF[41]=0; coeffs[41]=759; coeffc[41]=-1897;
	fD[42]=0; fMms[42]=2; fMmm[42]=-1; fF[42]=0; coeffs[42]=-713; coeffc[42]=-2117;
	fD[43]=2; fMms[43]=2; fMmm[43]=-1; fF[43]=0; coeffs[43]=-700; coeffc[43]=2354;
	fD[44]=2; fMms[44]=1; fMmm[44]=-2; fF[44]=0; coeffs[44]=691; coeffc[44]=0;
	fD[45]=2; fMms[45]=-1; fMmm[45]=0; fF[45]=-2; coeffs[45]=596; coeffc[45]=0;
	fD[46]=4; fMms[46]=0; fMmm[46]=1; fF[46]=0; coeffs[46]=549; coeffc[46]=-1423;
	fD[47]=0; fMms[47]=0; fMmm[47]=4; fF[47]=0; coeffs[47]=537; coeffc[47]=-1117;
	fD[48]=4; fMms[48]=-1; fMmm[48]=0; fF[48]=0; coeffs[48]=520; coeffc[48]=-1571;
	fD[49]=1; fMms[49]=0; fMmm[49]=-2; fF[49]=0; coeffs[49]=-487; coeffc[49]=-1739;

	fD[50]=2; fMms[50]=1; fMmm[50]=0; fF[50]=-2; coeffs[50]=-399; coeffc[50]=0;
	fD[51]=0; fMms[51]=0; fMmm[51]=2; fF[51]=-2; coeffs[51]=-381; coeffc[51]=-4421;
	fD[52]=1; fMms[52]=1; fMmm[52]=1; fF[52]=0; coeffs[52]=351; coeffc[52]=0;
	fD[53]=3; fMms[53]=0; fMmm[53]=-2; fF[53]=0; coeffs[53]=-340; coeffc[53]=0;
	fD[54]=4; fMms[54]=0; fMmm[54]=-3; fF[54]=0; coeffs[54]=330; coeffc[54]=0;
	fD[55]=2; fMms[55]=-1; fMmm[55]=2; fF[55]=0; coeffs[55]=327; coeffc[55]=0;
	fD[56]=0; fMms[56]=2; fMmm[56]=1; fF[56]=0; coeffs[56]=-323; coeffc[56]=1165;
	fD[57]=1; fMms[57]=1; fMmm[57]=-1; fF[57]=0; coeffs[57]=299; coeffc[57]=0;
	fD[58]=2; fMms[58]=0; fMmm[58]=3; fF[58]=0; coeffs[58]=294; coeffc[58]=0;
	fD[59]=2; fMms[59]=0; fMmm[59]=-1; fF[59]=-2; coeffs[59]=0; coeffc[59]=8752;

	//Latitude
	fD2 = new Array(60);
	fMms2= new Array(60);
	fMmm2 = new Array(60);
	fF2 = new Array(60);
	coeffs2 = new Array(60);
	
	fD2[0]=0; fMms2[0]=0; fMmm2[0]=0; fF2[0]=1; coeffs2[0]=5128122;
	fD2[1]=0; fMms2[1]=0; fMmm2[1]=1; fF2[1]=1; coeffs2[1]=280602;
	fD2[2]=0; fMms2[2]=0; fMmm2[2]=1; fF2[2]=-1; coeffs2[2]=277693;
	fD2[3]=2; fMms2[3]=0; fMmm2[3]=0; fF2[3]=-1; coeffs2[3]=173237;
	fD2[4]=2; fMms2[4]=0; fMmm2[4]=-1; fF2[4]=1; coeffs2[4]=55413;
	fD2[5]=2; fMms2[5]=0; fMmm2[5]=-1; fF2[5]=-1; coeffs2[5]=46271;
	fD2[6]=2; fMms2[6]=0; fMmm2[6]=0; fF2[6]=1; coeffs2[6]=32573;
	fD2[7]=0; fMms2[7]=0; fMmm2[7]=2; fF2[7]=1; coeffs2[7]=17198;
	fD2[8]=2; fMms2[8]=0; fMmm2[8]=1; fF2[8]=-1; coeffs2[8]=9266;
	fD2[9]=0; fMms2[9]=0; fMmm2[9]=2; fF2[9]=-1; coeffs2[9]=8822;

	fD2[10]=2; fMms2[10]=-1; fMmm2[10]=0; fF2[10]=-1; coeffs2[10]=8216;
	fD2[11]=2; fMms2[11]=0; fMmm2[11]=-2; fF2[11]=-1; coeffs2[11]=4324;
	fD2[12]=2; fMms2[12]=0; fMmm2[12]=1; fF2[12]=1; coeffs2[12]=4200;
	fD2[13]=2; fMms2[13]=1; fMmm2[13]=0; fF2[13]=-1; coeffs2[13]=-3359;
	fD2[14]=2; fMms2[14]=-1; fMmm2[14]=-1; fF2[14]=1; coeffs2[14]=2463;
	fD2[15]=2; fMms2[15]=-1; fMmm2[15]=0; fF2[15]=1; coeffs2[15]=2211;
	fD2[16]=2; fMms2[16]=-1; fMmm2[16]=-1; fF2[16]=-1; coeffs2[16]=2065;
	fD2[17]=0; fMms2[17]=1; fMmm2[17]=-1; fF2[17]=-1; coeffs2[17]=-1870;
	fD2[18]=4; fMms2[18]=0; fMmm2[18]=-1; fF2[18]=-1; coeffs2[18]=1828;
	fD2[19]=0; fMms2[19]=1; fMmm2[19]=0; fF2[19]=1; coeffs2[19]=-1794;
	
	fD2[20]=0; fMms2[20]=0; fMmm2[20]=0; fF2[20]=3; coeffs2[20]=-1749;
	fD2[21]=0; fMms2[21]=1; fMmm2[21]=-1; fF2[21]=1; coeffs2[21]=-1565;
	fD2[22]=1; fMms2[22]=0; fMmm2[22]=0; fF2[22]=1; coeffs2[22]=-1491;
	fD2[23]=0; fMms2[23]=1; fMmm2[23]=1; fF2[23]=1; coeffs2[23]=-1475;
	fD2[24]=0; fMms2[24]=1; fMmm2[24]=1; fF2[24]=-1; coeffs2[24]=-1410;
	fD2[25]=0; fMms2[25]=1; fMmm2[25]=0; fF2[25]=-1; coeffs2[25]=-1344;
	fD2[26]=1; fMms2[26]=0; fMmm2[26]=0; fF2[26]=-1; coeffs2[26]=-1335;
	fD2[27]=0; fMms2[27]=0; fMmm2[27]=3; fF2[27]=1; coeffs2[27]=1107;
	fD2[28]=4; fMms2[28]=0; fMmm2[28]=0; fF2[28]=-1; coeffs2[28]=1021;
	fD2[29]=4; fMms2[29]=0; fMmm2[29]=-1; fF2[29]=1; coeffs2[29]=833;
	
	fD2[30]=0; fMms2[30]=0; fMmm2[30]=1; fF2[30]=-3; coeffs2[30]=777;
	fD2[31]=4; fMms2[31]=0; fMmm2[31]=-2; fF2[31]=1; coeffs2[31]=671;
	fD2[32]=2; fMms2[32]=0; fMmm2[32]=0; fF2[32]=-3; coeffs2[32]=607;
	fD2[33]=2; fMms2[33]=0; fMmm2[33]=2; fF2[33]=-1; coeffs2[33]=596;
	fD2[34]=2; fMms2[34]=-1; fMmm2[34]=1; fF2[34]=-1; coeffs2[34]=491;
	fD2[35]=2; fMms2[35]=0; fMmm2[35]=-2; fF2[35]=1; coeffs2[35]=-451;
	fD2[36]=0; fMms2[36]=0; fMmm2[36]=3; fF2[36]=-1; coeffs2[36]=439;
	fD2[37]=2; fMms2[37]=0; fMmm2[37]=2; fF2[37]=1; coeffs2[37]=422;
	fD2[38]=2; fMms2[38]=0; fMmm2[38]=-3; fF2[38]=-1; coeffs2[38]=421;
	fD2[39]=2; fMms2[39]=1; fMmm2[39]=-1; fF2[39]=1; coeffs2[39]=-366;

	fD2[40]=2; fMms2[40]=1; fMmm2[40]=0; fF2[40]=1; coeffs2[40]=-351;
	fD2[41]=4; fMms2[41]=0; fMmm2[41]=0; fF2[41]=1; coeffs2[41]=331;
	fD2[42]=2; fMms2[42]=-1; fMmm2[42]=1; fF2[42]=1; coeffs2[42]=315;
	fD2[43]=2; fMms2[43]=-2; fMmm2[43]=0; fF2[43]=-1; coeffs2[43]=302;
	fD2[44]=0; fMms2[44]=0; fMmm2[44]=1; fF2[44]=3; coeffs2[44]=-283;
	fD2[45]=2; fMms2[45]=1; fMmm2[45]=1; fF2[45]=-1; coeffs2[45]=-229;
	fD2[46]=1; fMms2[46]=1; fMmm2[46]=0; fF2[46]=-1; coeffs2[46]=223;
	fD2[47]=1; fMms2[47]=1; fMmm2[47]=0; fF2[47]=1; coeffs2[47]=223;
	fD2[48]=0; fMms2[48]=1; fMmm2[48]=-2; fF2[48]=-1; coeffs2[48]=-220;
	fD2[49]=2; fMms2[49]=1; fMmm2[49]=-1; fF2[49]=-1; coeffs2[49]=-220;

	fD2[50]=1; fMms2[50]=0; fMmm2[50]=1; fF2[50]=1; coeffs2[50]=-185;
	fD2[51]=2; fMms2[51]=-1; fMmm2[51]=-2; fF2[51]=-1; coeffs2[51]=181;
	fD2[52]=0; fMms2[52]=1; fMmm2[52]=2; fF2[52]=1; coeffs2[52]=-177;
	fD2[53]=4; fMms2[53]=0; fMmm2[53]=-2; fF2[53]=-1; coeffs2[53]=176;
	fD2[54]=4; fMms2[54]=-1; fMmm2[54]=-1; fF2[54]=-1; coeffs2[54]=166;
	fD2[55]=1; fMms2[55]=0; fMmm2[55]=1; fF2[55]=-1; coeffs2[55]=-164;
	fD2[56]=4; fMms2[56]=0; fMmm2[56]=1; fF2[56]=-1; coeffs2[56]=132;
	fD2[57]=1; fMms2[57]=0; fMmm2[57]=-1; fF2[57]=-1; coeffs2[57]=-119;
	fD2[58]=4; fMms2[58]=-1; fMmm2[58]=0; fF2[58]=-1; coeffs2[58]=115;
	fD2[59]=2; fMms2[59]=-2; fMmm2[59]=0; fF2[59]=1; coeffs2[59]=107;
	

	var sumL = 0; var sumr = 0; var sumB = 0;

	for (x=0; x<60; x++)
	{
	var f = 1;
	if(abs(fMms[x])==1) f=fE;
	if(abs(fMms[x])==2) f=fE2;
	sumL += f*(coeffs[x]*sind(fD[x]*D+fMms[x]*Msun_mean+fMmm[x]*Mmoon_mean+fF[x]*F));
	sumr += f*(coeffc[x]*cosd(fD[x]*D+fMms[x]*Msun_mean+fMmm[x]*Mmoon_mean+fF[x]*F));
	f = 1;
	if(abs(fMms2[x])==1) f=fE;
	if(abs(fMms2[x])==2) f=fE2;
	sumB += f*(coeffs2[x]*sind(fD2[x]*D+fMms2[x]*Msun_mean+fMmm2[x]*Mmoon_mean+fF2[x]*F));
	}

	//Corrections
	sumL = sumL+3958*sind(A1)+1962*sind(Lmoon_mean-F)+318*sind(A2);
	sumB = sumB-2235*sind(Lmoon_mean)+382*sind(A3)+175*sind(A1-F)+175*sind(A1+F)+127*sind(Lmoon_mean-Mmoon_mean)-115*sind(Lmoon_mean+Mmoon_mean);
	
	//Longitude of the moon
	lambdaMm = norm_360_deg(Lmoon_mean+sumL/1000000);

	//Latitude of the moon
	betaM = sumB/1000000;

	//Distance earth-moon
	dEM = 385000.56+sumr/1000;

	//Apparent longitude of the moon
	lambdaMapp = lambdaMm+delta_psi;

	//Right ascension of the moon, apparent
	RAmoon = norm_360_deg(atan2((sind(lambdaMapp)*cosd(eps)-tand(betaM)*sind(eps)),cosd(lambdaMapp))/dtr);

	//Sidereal hour angle of the moon, apparent
	SHAmoon = 360-RAmoon;

	//Declination of the moon 
	DECmoon = asin(sind(betaM)*cosd(eps)+cosd(betaM)*sind(eps)*sind(lambdaMapp))/dtr;
	Dmoon = DECmoon;

	//GHA of the moon
	GHAmoon = norm_360_deg(GHAAtrue-RAmoon);

	//Horizontal parallax of the moon
	HPmoon = 3600*asin(6378.14/dEM)/dtr;

	//Semidiameter of the moon
	SDmoon = 3600*asin(1738/dEM)/dtr;

	//Geocentric angular distance between moon and sun
	LDist = acos(sind(Dmoon)*sind(Dsun)+cosd(Dmoon)*cosd(Dsun)*cosd(RAmoon-RAsun))/dtr;

	//Phase of the moon
	var i = lambdaMapp-lambda;
	k = 100*(1-cosd(i))/2;
	k = round(1000*k)/1000;
	}
}


//Ephemerides of Polaris
function Polaris()
{
  //Equatorial coordinates of Polaris at 2000.0 (mean equinox and equator 2000.0)
  var RApol0 = 37.95293333;
  var DECpol0 = 89.26408889;
  
  //Proper motion per year
  var dRApol = 2.98155/3600;
  var dDECpol = -0.0152/3600;
  
  //Equatorial coordinates at Julian Date T (mean equinox and equator 2000.0)
  var RApol1 = RApol0+100*TE*dRApol;
  var DECpol1 = DECpol0+100*TE*dDECpol;
  
  //Mean obliquity of ecliptic at 2000.0 in degrees
  var eps0_2000 = 23.439291111;
  
  //Transformation to ecliptic coordinates in radians (mean equinox and equator 2000.0)
  with(Math)
  {
  var lambdapol1 = atan2((sind(RApol1)*cosd(eps0_2000)+tand(DECpol1)*sind(eps0_2000)),cosd(RApol1));
  var betapol1 = asin(sind(DECpol1)*cosd(eps0_2000)-cosd(DECpol1)*sind(eps0_2000)*sind(RApol1));
  }
  
  //Precession
  var eta = (47.0029*TE-0.03302*TE2+0.00006*TE3)*dtr/3600;
  var PI0 = (174.876384-(869.8089*TE+0.03536*TE2)/3600)*dtr;
  var p0 = (5029.0966*TE+1.11113*TE2-0.0000006*TE3)*dtr/3600;
  with(Math)
  {
  var A1 = cos(eta)*cos(betapol1)*sin(PI0-lambdapol1)-sin(eta)*sin(betapol1);
  var B1 = cos(betapol1)*cos(PI0-lambdapol1);
  var C1 = cos(eta)*sin(betapol1)+sin(eta)*cos(betapol1)*sin(PI0-lambdapol1); 
  var lambdapol2 = p0+PI0-atan2(A1,B1);
  var betapol2 = asin(C1);  
  }
  
  //Nutation in longitude
  lambdapol2 += dtr*delta_psi;
  
  //Aberration
  var kappa = dtr*20.49552/3600;
  pi0 = dtr*(102.93735+1.71953*TE+0.00046*TE2);
  var e = 0.016708617-0.000042037*TE-0.0000001236*TE2;
  with(Math)
  {  
  dlambdapol = (e*kappa*cos(pi0-lambdapol2)-kappa*cos(dtr*Lsun_true-lambdapol2))/cos(betapol2);
  dbetapol = -kappa*sin(betapol2)*(sin(dtr*Lsun_true-lambdapol2)-e*sin(pi0-lambdapol2));
  }
  lambdapol2 += dlambdapol;
  betapol2 += dbetapol;
    
  //Transformation back to equatorial coordinates in radians
  with(Math)
  {
   var RApol2 =  atan2((sin(lambdapol2)*cosd(eps)-tan(betapol2)*sind(eps)),cos(lambdapol2));
   var DECpol2 = asin(sin(betapol2)*cosd(eps)+cos(betapol2)*sind(eps)*sin(lambdapol2));
  }
  
  //Finals
  GHApol = GHAAtrue-RApol2/dtr;
  GHApol = norm_360_deg(GHApol);
  SHApol = 360-RApol2/dtr;
  SHApol = norm_360_deg(SHApol);
  DECpol = DECpol2/dtr;    
}


//Calculation of the phase of the moon
function MoonPhase()
{
var x = lambdaMapp-lambda;
x = norm_360_deg(x);
if(x>0 && x<180) quarter = "+";
if(x>180 && x<360) quarter = "-";
if (k==0) quarter = "New ";
if (k==100) quarter = "Full ";
}

//Day of the week
function Weekday()
{
JD0h += 1.5;
var res = JD0h-7*Math.floor(JD0h/7);
var en_week = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
var ur_week = ["اتوار", "پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];

for(var en = 0; en < en_week.length; en++)
if (res == en) EN_DoW = en_week[en];
for(var ur = 0; ur < ur_week.length; ur++)
if (res == ur) UR_DoW = ur_week[ur];
}
//اردو اور انگریزی ایام کے نام کا اختتام۔

//نیومون کا آغاز
var NewMoonText = "";
var NewMoonInfo = null;

function NewMoon() {
  var root = (typeof window !== 'undefined') ? window : globalThis;

  if (
    typeof root.jdToCalendar !== 'function' ||
    typeof root.Sun !== 'function' ||
    typeof root.Moon !== 'function'
  ) {
    NewMoonText = "";
    NewMoonInfo = null;
    root.NewMoonInfo = null;
    return NewMoonText;
  }

  var hasLiveJDE = (typeof root.JDE !== 'undefined' && Number.isFinite(Number(root.JDE)));
  var hasLiveTE = (typeof root.TE !== 'undefined' && Number.isFinite(Number(root.TE)));

  // بعینہٖ وہی JDE استعمال کریں جس پر Main() / TimeMeasures() نے حساب کیا ہے
  var origJDE = hasLiveJDE
    ? Number(root.JDE)
    : (hasLiveTE ? 2451545 + Number(root.TE) * 36525 : NaN);

  if (!Number.isFinite(origJDE)) {
    NewMoonText = "";
    NewMoonInfo = null;
    root.NewMoonInfo = null;
    return NewMoonText;
  }

  var DAY_SEC = 86400;
  var J2000_JD = 2451545;
  var SYNODIC_MONTH = 29.530588853;
  var DERIV_DT = 1 / 144; // 10 منٹ (دن کے حصے میں)
  var MAX_ACCEPT_ERR_DEG = 1e-4; // ~0.03 سیکنڈ کی حفاظتی حد

  // JDE اور (JDE - J2000) دونوں کی float64 حد کے مطابق متحرک کم از کم چوڑائی
  function getMinWidthDays(jdVal) {
    var scale = Math.max(Math.abs(jdVal), Math.abs(jdVal - J2000_JD));
    return Math.max(1e-8, scale * 4e-15);
  }

  // Moon() کے Lmoon_mean کے ULP کے مطابق متحرک زاویاتی رواداری
  function getAngleTolDeg(jdVal) {
    var estTE = Math.abs((jdVal - J2000_JD) / 36525);
    var estLmoonAbs = Math.max(360, 481268 * estTE);
    var lmoonUlp = estLmoonAbs * 2.220446049250313e-16;
    var timeUlpDeg = getMinWidthDays(jdVal) * 14.5;
    return Math.max(1e-7, lmoonUlp * 32, timeUlpDeg * 0.25);
  }

  // ~1 ملی سیکنڈ کی حد (toFixed(3) راؤنڈنگ کے مطابق، تاکہ اگلا اجتماع ملے مگر 0.01s پہلے کا نہ چھوٹے)
  var MIN_ADVANCE = Math.max(1.2e-8, getMinWidthDays(origJDE) * 1.2);

  function norm360(x) {
    if (!Number.isFinite(x)) return NaN;
    var r = x % 360;
    if (r < 0) r += 360;
    return r >= 360 ? 0 : r;
  }

  function signedDiffDeg(a, b) {
    var d = norm360(a - b);
    if (!Number.isFinite(d)) return NaN;
    return (d > 180) ? d - 360 : d;
  }

  function applyJDEVars(targetJDE) {
    var t = (targetJDE - J2000_JD) / 36525;
    var t2 = t * t;
    var tau = 0.1 * t;
    var tau2 = tau * tau;

    root.JDE = targetJDE;
    root.TE = t;
    root.TE2 = t2;
    root.TE3 = t2 * t;
    root.TE4 = t2 * t2;
    root.TE5 = root.TE4 * t;

    root.Tau = tau;
    root.Tau2 = tau2;
    root.Tau3 = tau2 * tau;
    root.Tau4 = tau2 * tau2;
    root.Tau5 = root.Tau4 * tau;
  }

  function calcDiff(targetJDE) {
    applyJDEVars(targetJDE);
    root.Sun();
    root.Moon();
    return signedDiffDeg(Number(root.lambdaMapp), Number(root.lambda));
  }

  function pickCloserEndpoint(lo, fLo, hi, fHi) {
    var errLo = Math.abs(fLo);
    var errHi = Math.abs(fHi);
    var bestErr = Math.min(errLo, errHi);
    if (!Number.isFinite(bestErr) || bestErr >= MAX_ACCEPT_ERR_DEG) return NaN;
    return (errLo <= errHi) ? lo : hi;
  }

  // بریکٹڈ سیف گارڈڈ نیوٹن-بائی سیکشن (ULP-محفوظ، ±180° بدر کی چھلانگ سے محفوظ)
  function findBracketAndSolve(seedJDE) {
    if (!Number.isFinite(seedJDE)) return NaN;
    var angTol = getAngleTolDeg(seedJDE);
    var fSeed = calcDiff(seedJDE);
    if (!Number.isFinite(fSeed)) return NaN;
    if (Math.abs(fSeed) <= angTol) return seedJDE;

    var dir = fSeed < 0 ? 1 : -1;
    var stepDays = 0.5;
    var a = seedJDE;
    var fa = fSeed;
    var lo = NaN, hi = NaN, fLo = NaN, fHi = NaN;

    // ±8 دن تک قریبی صفر (اجتماع) کو بریکٹ کریں
    for (var s = 1; s <= 16; s++) {
      var b = seedJDE + dir * stepDays * s;
      var fb = calcDiff(b);
      if (!Number.isFinite(fb)) return NaN;
      if (Math.abs(fb) <= angTol) return b;

      if (dir > 0 && fa < 0 && fb > 0 && Math.abs(fa) < 90 && Math.abs(fb) < 90) {
        lo = a; fLo = fa; hi = b; fHi = fb;
        break;
      }
      if (dir < 0 && fa > 0 && fb < 0 && Math.abs(fa) < 90 && Math.abs(fb) < 90) {
        lo = b; fLo = fb; hi = a; fHi = fa;
        break;
      }
      a = b;
      fa = fb;
    }

    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(fLo < 0 && fHi > 0)) {
      return NaN;
    }

    var t = lo + 0.5 * (hi - lo);
    var prevWidth = hi - lo;
    var forceBisect = false;

    for (var iter = 0; iter < 60; iter++) {
      var curWidth = hi - lo;
      var minWidth = getMinWidthDays(t);
      angTol = getAngleTolDeg(t);

      if (curWidth <= minWidth || t <= lo || t >= hi) {
        return pickCloserEndpoint(lo, fLo, hi, fHi);
      }

      var ft = calcDiff(t);
      if (!Number.isFinite(ft)) return NaN;
      if (Math.abs(ft) <= angTol) return t;

      if (ft < 0) {
        lo = t; fLo = ft;
      } else {
        hi = t; fHi = ft;
      }

      curWidth = hi - lo;
      if (curWidth <= minWidth) {
        return pickCloserEndpoint(lo, fLo, hi, fHi);
      }

      var nextT = NaN;
      if (!forceBisect) {
        var hDeriv = Math.max(DERIV_DT, minWidth * 1000);
        var dPrev = calcDiff(t - hDeriv);
        var dNext = calcDiff(t + hDeriv);
        if (Number.isFinite(dPrev) && Number.isFinite(dNext)) {
          var delta = dNext - dPrev;
          if (delta < -180) delta += 360;
          if (delta > 180) delta -= 360;
          var speed = delta / (2 * hDeriv);
          if (Number.isFinite(speed) && speed > 1.0) {
            var cand = t - (ft / speed);
            if (cand > lo && cand < hi) {
              nextT = cand;
            }
          }
        }
      }

      if (!Number.isFinite(nextT)) {
        nextT = lo + 0.5 * curWidth;
      }
      if (nextT <= lo || nextT >= hi) {
        return pickCloserEndpoint(lo, fLo, hi, fHi);
      }

      forceBisect = (curWidth > 0.7 * prevWidth);
      prevWidth = curWidth;
      t = nextT;
    }

    return pickCloserEndpoint(lo, fLo, hi, fHi);
  }

  function readSettingsDeltaT() {
    var deltaEl = (document.forms && document.forms['InForm'] && document.forms['InForm'].elements['delta'])
      || document.getElementById('in-delta');
    if (deltaEl) {
      var raw = String(deltaEl.value || '').trim();
      if (raw !== '') {
        var val = (typeof root.evalMathExpr === 'function')
          ? root.evalMathExpr(raw)
          : Number(raw);
        if (Number.isFinite(val)) return val;
      }
    }
    return (typeof root.deltaT !== 'undefined' && Number.isFinite(Number(root.deltaT)))
      ? Number(root.deltaT)
      : 0;
  }

  function readGmtHours() {
    var gmtEl = (document.forms && document.forms['InForm'] && document.forms['InForm'].elements['gmt'])
      || document.getElementById('in-gmt');
    if (!gmtEl) return 0;
    var raw = String(gmtEl.value || '').trim();
    if (!raw) return 0;
    var val = (typeof root.evalMathExpr === 'function') ? root.evalMathExpr(raw) : NaN;
    if (!Number.isFinite(val) && typeof root.parseAnyAngleToDeg === 'function') {
      var ang = root.parseAnyAngleToDeg(raw);
      if (ang !== null && Number.isFinite(ang)) val = ang;
    }
    if (!Number.isFinite(val)) val = Number(raw);
    return (Number.isFinite(val) && val >= -14 && val <= 14) ? val : NaN;
  }

  function formatGmtLabel(gmtHours) {
    if (!Number.isFinite(gmtHours)) return "UT(!GMT)";
    if (Math.abs(gmtHours) < 1e-9) return "UT";
    var sign = gmtHours > 0 ? "+" : "-";
    var totalSec = Math.round(Math.abs(gmtHours) * 3600);
    var gh = Math.floor(totalSec / 3600);
    var rem = totalSec % 3600;
    var gm = Math.floor(rem / 60);
    var gs = rem % 60;
    var label = "GMT" + sign + String(gh).padStart(2, '0') + ":" + String(gm).padStart(2, '0');
    return gs > 0 ? (label + ":" + String(gs).padStart(2, '0')) : label;
  }

  function formatCalendarLine(cal) {
    var yy = (cal.year < 0 ? '-' : '') + String(Math.abs(cal.year)).padStart(4, '0');
    var mo = String(cal.month).padStart(2, '0');
    var dd = String(cal.day).padStart(2, '0');
    var hh = String(cal.hour).padStart(2, '0');
    var mi = String(cal.minute).padStart(2, '0');
    var ss = cal.second.toFixed(3).padStart(6, '0');
    return yy + "-" + mo + "-" + dd + " " + hh + ":" + mi + ":" + ss;
  }

  // Sun() اور Moon() کے متاثر ہونے والے تمام گلوبلز کا مکمل اسنیپ شاٹ
  var SAVED_GLOBALS = [
    'JDE', 'TE', 'TE2', 'TE3', 'TE4', 'TE5', 'Tau', 'Tau2', 'Tau3', 'Tau4', 'Tau5',
    'delta_psi', 'x',
    'Lsun_true', 'Lsun_prime', 'R', 'lambda', 'RAsun', 'SHAsun', 'DECsun', 'Dsun',
    'GHAsun', 'SDsun', 'HPsun', 'EOT',
    'Lmoon_mean', 'D', 'Msun_mean', 'Mmoon_mean', 'F', 'A1', 'A2', 'A3', 'fE', 'fE2',
    'fD', 'fMms', 'fMmm', 'fF', 'coeffs', 'coeffc',
    'fD2', 'fMms2', 'fMmm2', 'fF2', 'coeffs2',
    'lambdaMm', 'betaM', 'dEM', 'lambdaMapp', 'RAmoon', 'SHAmoon', 'DECmoon', 'Dmoon',
    'GHAmoon', 'HPmoon', 'SDmoon', 'LDist', 'k'
  ];

  var snapshot = {};
  for (var si = 0; si < SAVED_GLOBALS.length; si++) {
    var sk = SAVED_GLOBALS[si];
    snapshot[sk] = {
      existed: Object.prototype.hasOwnProperty.call(root, sk),
      value: root[sk]
    };
  }

  var targetJDE = NaN;
  var finalResidualDeg = NaN;

  try {
    // lambdaMapp - lambda میں delta_psi کٹ جاتا ہے، اس لیے تلاش میں Nutation() کی ضرورت نہیں
    root.delta_psi = 0;
    applyJDEVars(origJDE);
    root.Sun();
    root.Moon();

    var startTol = getAngleTolDeg(origJDE);
    var curDiff = norm360(Number(root.lambdaMapp) - Number(root.lambda));

    if (Number.isFinite(curDiff)) {
      var isAtConjunctionNow = (curDiff <= startTol || (360 - curDiff) <= startTol);
      var seedOffsetDays = isAtConjunctionNow
        ? SYNODIC_MONTH
        : ((360 - curDiff) / 12.190749117);

      targetJDE = findBracketAndSolve(origJDE + seedOffsetDays);

      // اگر پہلی کوشش ناکام ہو یا عین اجتماع کے لمحے کے آگے نہ ہو تو اگلے ماہ پر دوبارہ حل کریں
      if (!Number.isFinite(targetJDE) || targetJDE <= origJDE + MIN_ADVANCE) {
        var nextSeed = (Number.isFinite(targetJDE) ? targetJDE : origJDE) + SYNODIC_MONTH;
        targetJDE = findBracketAndSolve(nextSeed);
      }

      // غیر معمولی رفتار پر اگر کسی وجہ سے ایک ماہ آگے چلا جائے تو پچھلا جائز اجتماع جانچیں
      if (Number.isFinite(targetJDE) && (targetJDE - origJDE) > 28.5) {
        var earlierJDE = findBracketAndSolve(targetJDE - SYNODIC_MONTH);
        if (
          Number.isFinite(earlierJDE) &&
          earlierJDE > origJDE + MIN_ADVANCE &&
          earlierJDE < targetJDE - 1
        ) {
          targetJDE = earlierJDE;
        }
      }

      if (!Number.isFinite(targetJDE) || targetJDE <= origJDE + MIN_ADVANCE || (targetJDE - origJDE) > 32) {
        targetJDE = NaN;
      } else {
        finalResidualDeg = calcDiff(targetJDE);
      }
    }
  } finally {
    for (var ri = 0; ri < SAVED_GLOBALS.length; ri++) {
      var rk = SAVED_GLOBALS[ri];
      if (snapshot[rk].existed) {
        root[rk] = snapshot[rk].value;
      } else {
        try { delete root[rk]; } catch (e) { root[rk] = undefined; }
      }
    }
  }

  if (!Number.isFinite(targetJDE)) {
    NewMoonText = "";
    NewMoonInfo = null;
    root.NewMoonInfo = null;
    return NewMoonText;
  }

  // خالص سیٹنگ کا ΔT استعمال کریں (کوئی پوشیدہ اوور رائیڈ نہیں)
  var dT = readSettingsDeltaT();
  var jdUT = targetJDE - (dT / DAY_SEC);

  // درج شدہ GMT جمع کر کے مقامی تاریخ و وقت کی تصحیح (1582 جولین/گریگورین اور BCE سمیت)
  var gmtHours = readGmtHours();
  var gmtOffset = Number.isFinite(gmtHours) ? gmtHours : 0;
  var tzLabel = formatGmtLabel(gmtHours);

  var jdLocal = jdUT + (gmtOffset / 24);
  var cal = root.jdToCalendar(jdLocal);
  var calTag = cal.isGregorian === false ? " [J]" : "";

  // محض انتباہ کے لیے موازنہ: حساب میں صرف سیٹنگ کا ΔT ہی رہتا ہے
  var deltaTWarning = "";
  if (typeof root.getHistoricalUtcDefaults === 'function') {
    var refInfo = root.getHistoricalUtcDefaults({ valid: true, jd: jdUT, ut: root.jdToCalendar(jdUT) });
    if (refInfo && Number.isFinite(refInfo.deltaT) && Math.abs(dT - refInfo.deltaT) > 120) {
      deltaTWarning = "ΔT انتباہ: درج شدہ " + dT.toFixed(1) + "s، متوقع " + refInfo.deltaT.toFixed(1) + "s";
    }
  }

  NewMoonText = formatCalendarLine(cal) + " " + tzLabel + calTag;

  NewMoonInfo = {
    text: NewMoonText,
    urduText: "نیا چاند: " + NewMoonText + (cal.year <= 0 ? " (" + (1 - cal.year) + " ق م)" : ""),
    jdTT: targetJDE,
    jdUT1: jdUT,
    jdLocal: jdLocal,
    cal: cal,
    isGregorian: cal.isGregorian,
    calendarType: cal.calendarType,
    bceYear: cal.year <= 0 ? (1 - cal.year) : null,
    residualDeg: finalResidualDeg,
    deltaT: dT,
    deltaTWarning: deltaTWarning,
    gmtHours: gmtHours,
    tzLabel: tzLabel
  };
  root.NewMoonInfo = NewMoonInfo;

  return NewMoonText;
}
//نیومون کا اختتام

//اضافی سطر ”فنکشن کال کیا گیا“
CalcRefraction();

// Data output
function Output()
{
elong = Math.abs(norm_180_deg(lambdaMapp - lambda));

//Aries
AR = GHAAtrue;

//Polaris
GHApolaris = GHApol;
SHApolaris = SHApol;
DECpolaris = DECpol;

//Obliquity of Ecliptic
OoE = eps0;
tOoE = eps;

with(Math)
	{
	//Illumination
	var illum=quarter+k+"%";	
	}

with(document)
	{
	OutForm.SunGHA.value = GHAsun;
	OutForm.SunSHA.value = SHAsun;
	OutForm.SunDEC.value = DECsun;
	OutForm.SunSD.value = SDsun/3600;
	OutForm.SunHP.value = HPsun/3600;
	OutForm.lambda.value = norm_360_deg(lambda);
	OutForm.EOT.value = EOT/-60;
	
	OutForm.MoonGHA.value = GHAmoon;
	OutForm.MoonSHA.value = SHAmoon;
	OutForm.MoonDEC.value = DECmoon;
	OutForm.MoonSD.value = SDmoon/3600;
	OutForm.MoonHP.value = HPmoon/3600;
	OutForm.lambdaMapp.value = norm_360_deg(lambdaMapp);
	OutForm.Moonillum.value = illum;
	OutForm.elong.value = elong;
	OutForm.NewMoon.value = NewMoonText;

	
	OutForm.Aries.value = AR;
	OutForm.PolarisGHA.value = GHApolaris;
	OutForm.PolarisSHA.value = SHApolaris;
	OutForm.PolarisDEC.value = DECpolaris;
	OutForm.SidTmean.value = SidTm/15;
	OutForm.SidTapp.value = SidTa/15;
	OutForm.EoEquin.value = EoEout;
	OutForm.dpsi.value = " "+Math.round(3600000*delta_psi)/1000+"″";
	OutForm.deps.value = " "+Math.round(3600000*delta_eps)/1000+"″";
	OutForm.obliq.value = ""+OoE;
	OutForm.trueobliq.value = ""+tOoE;
	OutForm.JulianDay.value = " "+Math.round(1000000*JD)/1000000;
	OutForm.JulianEphemDay.value = " "+Math.round(1000000*JDE)/1000000;
	OutForm.LunarDist.value = " "+LDist;
	OutForm.DayOfWeek.value = EN_DoW;	
	OutForm.UrduDayOfWeek.value = UR_DoW;	
	}
}
