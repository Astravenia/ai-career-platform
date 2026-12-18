import {zh} from './lang.mjs?v=240'
// Match literal UI labels only. Never rewrite field values, links or source job text.
const words=new Map(`
Overview|求职概览
Jobs|找工作
Applications|投递记录
Resumes|我的简历
Settings|个人资料
Search|求职偏好
Candidates|学生管理
Open source|开源代码
Data & privacy|数据与隐私
Privacy & data|隐私与数据
Exit demo|退出演示
Sign out|退出登录
Browse jobs →|浏览岗位 →
Interactive demo · Sample jobs only|互动演示 · 以下均为示例岗位
Try your PDF →|试试你的简历 →
Open your workspace|登录求职工作台
Free and open source · Open registration ·|免费开源 · 开放注册 ·
Free and open source · Hosted access by invitation ·|免费开源 · 邀请注册 ·
Source|源代码
Use the same Google account on any device. Your resume, preferences and history stay together.|用同一 Google 账号登录，跨设备查看简历、求职偏好和投递记录。
Continue with Google →|使用 Google 登录 →
Sign-in only shares your identity and email. Connect Gmail separately if you want receipt matching.|登录仅获取身份和邮箱地址。需要同步投递回执时，再单独授权 Gmail。
Use a private access key|使用个人访问密钥
Private access key|个人访问密钥
Sign in →|登录 →
Try without signing in →|免登录体验 →
GET STARTED|开始求职
Choose your target roles|选择求职方向
Find jobs with your resume|上传简历，开始找工作
Choose a PDF and check the suggested details. You can search, save jobs and track progress without connecting Gmail.|上传一份 PDF 即可开始。也可以按 DS、MLE 和 DA 分别准备，系统会逐岗推荐简历。找工作和记录进度无需授权 Gmail。
Upload resume →|上传简历 →
Upload resume|上传简历
Add another resume|再加一份简历
Edit preferences|编辑偏好
Fresh data jobs →|最新数据岗 →
All matches →|查看全部 →
Top matches this week|本周优先看
Save|收藏
Details →|详情 →
Scheduled search|自动搜索
● On|● 已开启
Paused|已暂停
Pause search|暂停搜索
Enable search|开启搜索
Run now|立即搜索
Set up your desk|开始设置
Search preferences|求职偏好
United States · Early career|美国 · 应届与初级
United States · Experienced|美国 · 有工作经验
United States · Internships|美国 · 实习
Saved|已收藏
Applied|已投递
Interviews|面试中
Offers|已获录用
Recent activity|最近动态
View tracker →|查看记录 →
Review →|查看 →
No records yet|暂时没有记录
Save a job or add one from another site.|收藏感兴趣的岗位，也可以手动添加站外投递。
Open tracker|打开投递记录
See my matches|查看推荐
Set preferences|设置求职偏好
Use this version|设为默认
Download|下载
Delete|删除
Delete resume|删除简历
Delete this resume?|删除这份简历？
This permanently removes the saved PDF from your workspace. You cannot undo this.|文件将永久删除，无法撤销。
Search and auto-apply will pause. Pending attempts will be canceled. No other resume will be selected automatically.|搜索和自动投递将暂停，尚未执行的任务会取消。请手动选择另一份默认简历。
Cancel|取消
SEARCH PREFERENCES|求职偏好
Review your search|核对简历信息与求职方向
Check the suggested fields before saving. Add work authorization and sponsorship later if you need cloud submission.|先核对从简历提取的信息。搜索岗位无需填写工作许可或签证担保信息。
First name|名（英文）
Last name|姓（英文）
Application email|投递邮箱
US phone (optional)|美国手机号（选填）
LinkedIn (optional)|LinkedIn（选填）
GitHub (optional)|GitHub（选填）
Choose up to four roles|选择求职方向，最多 4 项
Career stage|职业阶段
Choose a stage|请选择阶段
Internship|实习
New graduate / early career|应届与初级
Experienced|有工作经验
Where can you work?|工作方式
Remote or in person|远程、现场均可
Remote only|仅远程
Office or hybrid|现场或混合
Preferred city (optional)|目标城市（选填英文）
Daily shortlist|每日收藏上限
Automatically save new matches for review each day. No applications will be sent.|每天自动收藏新匹配的岗位，供你筛选。不会自动提交。
Find my matches →|保存并查看推荐 →
Full profile|完整资料
Find openings|搜索岗位
Sources|招聘来源
Fresh data jobs|最新数据岗
For you|为你推荐
All new jobs|全部新岗位
Previously viewed|浏览记录
Past 24 hours|近 24 小时
Today & yesterday|今天与昨天
Past 7 days|近 7 天
Past week|近 7 天
Past 30 days|近 30 天
Past 3 days|近 3 天
Newly found · undated|新发现 · 发布日期未知
Undated · found in 24h|近 24 小时发现 · 发布日期未知
Includes previously viewed roles and employer sites. Workday dates have no exact time. Today and yesterday use UTC. First seen refers to discovery, not publication.|包括已浏览岗位。部分来源仅提供日期，今天和昨天按 UTC 计算。“发现”指本站首次收录。
Job title or company|职位或公司
Job title or company, e.g. Product Analyst|职位或公司，例如 DS、产品分析师
City or state|城市或州（英文）
Job family|方向
Data Scientist|数据科学家 DS
Data Analyst|数据分析师 DA
Machine Learning Engineer|机器学习工程师 MLE
Business Analyst|商业分析师 BA
Software Engineer|软件工程师 SWE
Data Engineer|数据工程师 DE
Analytics Engineer|分析工程师
All job families|全部方向
Date posted|发布时间
Any posting date|不限发布时间
Level in title|经验要求
All levels|不限级别
Early career|应届与初级
Senior & lead|高级及以上
Level unspecified|未注明级别
Sort by|排序
Recently viewed|最近浏览
Company mix|不同公司交错展示
Freshness & fit|时效与匹配度
Newest first|最新发布
Best fit|匹配度优先
Hide senior titles|隐藏高级岗
Remote|远程
Analyst duties in description|有明确分析职责
Smaller job boards · ≤50 openings|在招岗位不超过 50 个的公司
Clear filters|清空筛选
No matches with these filters|没有符合条件的岗位
Try another title or location.|换个职位名称或地区试试。
Finish setting up|先完善求职资料
Upload a PDF and save your preferences to see jobs.|上传 PDF 并保存求职偏好，即可查看推荐。
No new matches here|暂无新的匹配岗位
Browse other roles and locations with your current filters.|可以扩大方向或地区，查看其他岗位。
Search all openings|查看全部岗位
Nothing viewed yet|暂无浏览记录
Openings you view will appear here.|看过的岗位会出现在这里。
No unseen jobs|没有尚未浏览的岗位
Check roles you’ve viewed or saved.|查看浏览记录或已收藏岗位。
Application tracker|投递进度
Export CSV|导出 CSV
+ Add job|+ 添加岗位
Search jobs, companies or notes|搜索岗位、公司或备注
Search records|搜索记录
Filter applications|筛选投递
All statuses|全部状态
Offer|录用
Rejected|已拒绝
Queued|排队中
Checking form|核对表单
Submitting|提交中
Site confirmed|网站已确认
Email confirmed|邮件已确认
Check receipt|待核对回执
Held after check|等待处理
Submitted by you|已手动投递
Test only|测试
Interview|面试中
Closed|已归档
Weekly report & export|每周报告与导出
No matching records|没有符合条件的记录
Try another filter or save a job.|试试其他筛选条件，或先收藏岗位。
Browse jobs|浏览岗位
Add an outside job|添加站外岗位
Company|公司
Job title|岗位名称
Location|地点
Public job link (optional)|公开招聘链接（选填）
Stage|当前进度
Already applied|已投递
Add to tracker|保存记录
Close ×|关闭 ×
Notes & follow-up|备注和跟进
Next follow-up|下次跟进
Private note|个人备注
Recruiter, next step or interview prep|招聘联系人、下一步安排或面试准备
Save note & date|保存备注与日期
Review the original requirements before applying.|投递前请核对雇主的原始招聘要求。
Compare resume with job description →|对比完整职位描述 →
Checking the job description…|正在读取职位描述…
In both|匹配的技能
Only detected in the listing|仅在岗位中发现
Keyword comparison only. Verify each requirement on the employer site.|仅比较关键词，具体要求请以雇主网站为准。
Description unavailable. Check the employer page for current requirements.|暂时无法读取职位描述，请查看雇主官网。
Try autofill on a sample form|试用自动填表
Only the fictional sample profile is used. Edit a field first to see it preserved.|只使用虚构的示例资料。你可以先手填一项，助手会保留它。
Email|邮箱
Phone|电话
I agree to the sample terms|我同意示例条款
Fill blank fields|填入空白字段
Review sample fields|核对填写结果
Resume & cover letter|简历和求职信
Save for review|收藏到投递记录
Skip job|跳过岗位
I submitted this|标记已投递
Mark interview|进入面试
Archive|归档
Back to interview|返回面试阶段
Autofill with Chrome|用 Chrome 自动填表
First time?|首次使用？
Download the helper|下载填表助手
, unzip it and choose Load unpacked in Chrome Extensions with Developer mode on.|，解压后在 Chrome 扩展程序中开启开发者模式，选择“加载已解压的扩展程序”。
1. Open the extension here and confirm this job.|1. 在此打开扩展，确认岗位与推荐简历。
2. Open Employer form and click the extension again.|2. 打开雇主申请表，再次点击扩展。
3. Review the suggested fields, fill and attach your resume.|3. 核对字段，确认填入后手动附上简历。
Include links, education and latest employer|同时提供个人链接、教育和最近工作信息
Contact details stay in extension session memory. Access expires after 15 minutes. Click Clear after use. Employers may save edits immediately.|资料仅在扩展的本次会话中保存，15 分钟后失效。用后请清除。雇主网站可能即时保存输入。
Review the employer’s questions. Use the saved resume below. Mark a submission only after seeing confirmation.|核对雇主的问题并使用下方简历。看到提交成功后，再标记已投递。
Copy saved answers|复制已保存的答案
Copy|复制
Copied|已复制
Full name|姓名
University|学校
Major|专业
Years of experience|工作年限
Employer form ↗|打开雇主申请表 ↗
Employer site ↗|雇主官网 ↗
Saved to Applications. No application sent.|已收藏到投递记录，未提交申请。
Sample updated for this session.|已更新本次演示记录。
Workspace updated.|工作台已更新。
Resume saved. Check your suggested details.|已保存简历，请核对识别出的信息。
Search preferences saved. No applications sent.|已保存求职偏好，未提交申请。
PDF updated. Search and auto-apply paused.|简历已更新，搜索和自动投递已暂停。
Reading PDF…|正在读取 PDF…
Please choose a PDF smaller than 1.5 MB.|请上传不超过 1.5 MB 的 PDF。
Use a PDF with 10 pages or fewer.|请上传不超过 10 页的 PDF。
No supported skills detected. Try a searchable PDF.|未能识别技能，请使用可复制文字的 PDF。
Select one to four target roles.|请选择 1 到 4 个求职方向。
Application profile|申请资料
US roles only. Use confirmed answers for this applicant. Contact fields are needed for auto-apply. Only an authorized application shares your PDF and required answers.|仅适用于美国岗位。请使用本人确认的信息。只有单独授权投递后，系统才会向雇主提供简历和必填答案。
First name for applications|投递用名
Last name for applications|投递用姓
US phone for applications|投递用美国电话
Current location|现居城市和州
Target roles · choose up to 4|目标方向 · 最多 4 项
Degree-specific roles (optional)|学历要求（选填）
Skip degree-specific titles|跳过明确限定学历的职位
High school|高中
Bachelor’s|本科
Master’s|硕士
PhD|博士
Work arrangement|工作方式
Open to remote or office|远程、现场均可
Office / hybrid|现场或混合
Daily shortlist size|每日收藏数量
Authorized to work in the US now?|当前是否有美国工作许可？
US sponsorship needed?|需要雇主办理美国工作签证或相关手续吗？
Choose timing…|选择时间…
No, neither now nor later|现在和未来都不需要
Only in the future|仅未来需要
Yes, now and in the future|现在及未来均需要
Only now|仅现在需要
Yes, timing not yet specified|需要，时间待确定
Currently located in the US? (optional)|目前是否在美国？（选填）
Current or most recent employer (optional)|当前或上一家雇主（选填）
Current or most recent title (optional)|当前或上一份职位（选填）
Yes|是
No|否
Choose…|请选择…
Leave unanswered|暂不回答
Reusable answers|常用申请信息
Current US ZIP code|美国邮编
Public portfolio URL|作品集链接
Education and experience|教育与经历
University or college|学校
Field of study|专业
Graduation month|毕业年月
GitHub profile URL|GitHub 主页
GPA on a 4.0 scale|GPA（4 分制）
Preferred first name|常用名
Are you at least 18 years old?|是否已满 18 岁？
How soon could you start?|最快何时入职？
Open to relocation?|愿意搬迁吗？
Save preferences|保存偏好
Run history|搜索记录
No searches yet.|暂时没有搜索记录。
Delete workspace|删除工作台
Employer questions & notices|雇主问题与声明
Saving pauses search and auto-apply. Restart them in Overview.|保存会暂停搜索和自动投递，可在概览中重新开启。
For sponsorship, include any required employer immigration filings or registration, including CPT and STEM OPT. A combined answer alone cannot fill separate questions.|请考虑需要雇主办理的移民申请或登记（包括 CPT 和 STEM OPT）。仅填写合并答案时，分开询问的题目需要手动确认。
Optional. Fill these once for matching questions on supported Greenhouse forms. Leave a field blank if it depends on the job.|选填。用于支持的 Greenhouse 表单中含义一致的问题。因岗位而异的答案请留空。
Expected annual base salary · USD|期望年薪（基本工资，美元）
Expected annual total compensation · USD|期望年度总薪酬（美元）
Optional. Use the school and degree you want to report. Leave uncertain answers blank.|选填。请填写投递时使用的学校和学历，不确定的项目可留空。
Completed years of professional experience|已完成的全职工作年限
Willing to travel for work?|愿意出差吗？
Open to hybrid work?|接受混合办公吗？
Willing to work in a New York City office?|愿意在纽约市办公室工作吗？
Include data entry, monitoring and quality analyst roles when targeting Data Analyst.|搜索数据分析师时，包含数据录入、监控和质量分析岗位。
Allow related analyst titles without requiring a description match. Leave off to use the stricter description option on Overview.|纳入名称相关的分析岗位，即使描述中未确认分析职责。关闭后可在概览选择更严格的标准。
Current and previous employers, including internships|当前及曾任职的公司（含实习）
This history is complete, including internships. Answer No to simple past employment questions for other employers.|我已列出全部工作及实习经历。对其他公司简单询问是否曾在该公司任职时，可回答“否”。
Confirmed never worked here (optional)|确认未任职的公司（选填）
A missing resume entry alone will stay unanswered. Questions about affiliates, prior applications or contracting still need review.|不会仅凭简历未列出就替你回答。关联公司、过往申请及合同工经历仍需核实。
Privacy preferences|隐私偏好
Choose once for supported Greenhouse questions. These choices apply only to applications you authorize. Leave unchecked to review each request.|以下选项仅适用于已授权投递的部分 Greenhouse 问题。不勾选则逐项核对。
Allow data use solely to evaluate this application when the form asks for that specific purpose. Acknowledge the Twilio and Monster Energy processing statements below. This does not confirm I have read a notice.|仅在明确询问这一用途时，同意使用数据评估本次申请，并认可下方 Twilio 和 Monster Energy 的处理声明。这不代表已阅读其他通知。
Choose No for supported recruiting marketing email opt-ins.|对支持的招聘营销邮件订阅选项选择“否”。
Choose No for supported recruiting text message opt-ins.|对支持的招聘营销短信订阅选项选择“否”。
What can be answered automatically?|哪些问题可以自动填写？
Only the candidate can confirm after reading. A changed notice requires a new review.|须由申请人本人阅读后确认，声明更新后需重新核对。
KBRA · Optional|KBRA · 选填
Cloudflare · Optional|Cloudflare · 选填
Run one private test submission after enabling search. No employer is contacted.|开启搜索后进行一次内部测试，不联系任何雇主。
The test checks the current PDF and answers and returns a test receipt. Real job matches do not confirm visa eligibility.|测试会检查当前简历与答案并生成测试回执。岗位匹配不能证明符合签证要求。
Any US city|美国任意城市
If requested|按需填写
One employer per line|每行一家
One employer per line. Useful if history is incomplete.|每行一家，适用于工作记录不完整的情况。
e.g. Two weeks after accepting an offer|例如，接受录用后两周
Tracker updated.|已更新投递记录。
Added by you. No verified submission.|自行添加，尚未核实提交结果。
Saved for manual review. No application sent.|已收藏，尚未投递。
Illustrative data for the demo. No application was submitted.|仅为示例，未提交真实申请。
Matched your search. Check the form and required answers.|符合搜索偏好，请查看申请表及必填项。
Review form|核对表单
Use current resume|改用默认简历
Complete the application on the employer site.|请在公司招聘网站完成投递。
Resume deleted|简历已删除
Resume deleted.|已删除简历。
Resume updated for this job. No application sent.|已更换这条记录的简历，未发送申请。
File not found.|找不到文件。
Choose a PDF.|请选择 PDF 文件。
Invalid PDF.|PDF 文件格式无效。
Enter a valid US phone number.|请填写有效的美国电话号码。
Enter your 10-digit US telephone number.|请填写 10 位美国电话号码。
Enter a LinkedIn profile URL or leave it blank.|请填写 LinkedIn 个人主页链接或留空。
Enter a GitHub profile URL.|请填写 GitHub 个人主页链接。
Enter a US ZIP code or leave it blank.|请填写有效的美国邮编或留空。
Ten versions saved. Delete a version to make room.|已保存 10 份简历，请先删除不用的历史版本。
Job description|职位描述
Resume text|简历原文
Editable draft|可编辑草稿
Prioritize relevant bullets|优先展示相关经历
Save resume PDF|保存简历 PDF
Cover letter|求职信
Draft from current text|根据当前内容起草
Editable cover letter|可编辑求职信
Save letter PDF|保存求职信 PDF
Download letter text|下载求职信文本
Review extracted text, dates and bullet boundaries. Combine wrapped lines before sorting. Only neighboring bullets move. The original PDF and automatic submissions stay unchanged.|请核对提取的文字、日期和段落。排序前合并断行，只调整相邻的经历要点。原始 PDF 与自动投递设置保持不变。
Runs locally. The letter uses matching resume bullets verbatim. Review the text before sharing. Drafts do not change automatic submissions.|在本地生成，直接引用简历中相关的经历。分享前请核对。草稿不会修改自动投递内容。
Loading the original posting and PDF…|正在加载岗位原文和简历…
Sample search only. Sign in to run a live search.|当前为示例，登录后即可搜索真实岗位。
Sign in to save personal information.|请登录后保存个人资料。
Gmail receipts|Gmail 投递回执
Save & return to review|保存并返回审核
Import prior job records|导入历史投递
Check connection|检查连接
Connect Gmail|连接 Gmail
Disconnect|解除绑定
Optional auto-apply|可选自动投递
Advanced settings · Optional auto-apply|高级设置 · 可选自动投递
`.trim().split('\n').map(row=>row.split('|')))
export function txt(text){
 if(!zh||!text)return text
 const s=text.trim()
 const label=words.get(s)??(/^Due · \d+$/.test(s)?s.replace('Due','待跟进'):/^\d+ roles$/.test(s)?s.replace(' roles',' 个岗位'):null)
 return label?text.replace(s,label):text
}
function translate(node){
 if(node.nodeType===3){
  if(node.parentElement?.closest('script,textarea,[data-raw],style,option:not([value])'))return
  const s=txt(node.data)
  if(s!==node.data)node.data=s
 }else if(node.nodeType===1&&!node.matches('script,textarea,[data-raw],style')){
  for(const key of ['aria-label','placeholder']){
   if(node.hasAttribute(key)){
    const raw=node.getAttribute(key),label=txt(raw)
    if(raw!==label)node.setAttribute(key,label)
   }
  }
  for(const child of node.childNodes)translate(child)
 }
}
export function localize(el){if(zh)translate(el)}
const watcher=new MutationObserver(list=>{
 if(!zh)return
 for(const change of list)for(const added of change.addedNodes)if(added.isConnected)translate(added)
})
for(const id of ['app','modal','toast']){
 const el=document.getElementById(id)
 if(el)watcher.observe(el,{subtree:true,childList:true})
}
