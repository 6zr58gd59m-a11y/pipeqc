// 常用句库：开会、现场检验、报检整改、日常沟通
export const PHRASE_GROUPS = [
  {
    id: 'meet',
    label: '会议',
    items: [
      { zh: '我们先过一下上次会议的待办事项。', en: 'Let us go through the action items from the last meeting.' },
      { zh: '这一项由我方负责，本周五之前给你答复。', en: 'This item is on our side. We will get back to you by this Friday.' },
      { zh: '请把这条意见写进会议纪要，我们会后回复。', en: 'Please record this comment in the minutes, we will reply after the meeting.' },
      { zh: '我需要和我的团队确认一下，稍后回复你。', en: 'I need to check with my team and will reply to you shortly.' },
      { zh: '能否再解释一下这条意见的具体要求？', en: 'Could you please clarify the exact requirement of this comment?' },
      { zh: '我们确认可以按这个方案执行。', en: 'We confirm that we can proceed with this plan.' },
      { zh: '这个时间节点对我们来说太紧了，能否延后一周？', en: 'This schedule is too tight for us. Could we have one more week?' },
      { zh: '下周同一时间再开一次跟进会。', en: 'Let us have a follow-up meeting at the same time next week.' }
    ]
  },
  {
    id: 'insp',
    label: '现场检验',
    items: [
      { zh: '这个焊口什么时候可以报检？', en: 'When can this weld be submitted for inspection?' },
      { zh: '请在做水压试验前通知我，我要见证。', en: 'Please inform me before the hydrostatic test, I need to witness it.' },
      { zh: '请提供这一批管材的材质证明书。', en: 'Please provide the mill certificate for this batch of pipes.' },
      { zh: '这里的错边超出了标准要求，需要整改。', en: 'The misalignment here exceeds the standard requirement and needs to be corrected.' },
      { zh: '这道焊缝需要打磨后重新做渗透检测。', en: 'This weld needs to be ground and re-tested by penetrant testing.' },
      { zh: '这个支架的安装位置与图纸不符。', en: 'The support is not installed in accordance with the drawing.' },
      { zh: '请把射线检测报告发给我们的质检部门。', en: 'Please send the RT report to our QC department.' },
      { zh: '我们可以安排明天上午进行检验。', en: 'We can arrange the inspection tomorrow morning.' }
    ]
  },
  {
    id: 'close',
    label: '整改关闭',
    items: [
      { zh: '这条意见已经整改完成，请现场确认关闭。', en: 'This comment has been rectified. Please confirm closure on site.' },
      { zh: '附上整改前后的照片，请查收。', en: 'Please find the before and after photos attached.' },
      { zh: '你们什么时候可以提交关闭证据？', en: 'When can you submit the evidence for closure?' },
      { zh: '尾项清单上还剩 5 项没有关闭。', en: 'There are 5 items still open on the punch list.' },
      { zh: '这个属于材料问题，我们会向供应商索赔。', en: 'This is a material issue. We will claim against the supplier.' },
      { zh: '我们需要重新提交焊接工艺规程给船东审核。', en: 'We need to resubmit the WPS to the owner for review.' }
    ]
  },
  {
    id: 'daily',
    label: '日常沟通',
    items: [
      { zh: '下午好，请问您有时间看一下这个吗？', en: 'Good afternoon, do you have a moment to look at this?' },
      { zh: '不好意思，我没听清，能再说一遍吗？', en: 'Sorry, I did not catch that. Could you say it again?' },
      { zh: '我用中文写，然后翻译给您确认。', en: 'I will write it in Chinese and translate it for your confirmation.' },
      { zh: '这个问题我明白了，谢谢您的解释。', en: 'I understand this issue now. Thank you for the explanation.' },
      { zh: '请稍等，我查一下图纸。', en: 'One moment please, let me check the drawing.' },
      { zh: '我们一起到现场看一下吧。', en: 'Let us go to the site and take a look together.' },
      { zh: '我把会议纪要发到您的邮箱。', en: 'I will send the meeting minutes to your email.' }
    ]
  }
];
