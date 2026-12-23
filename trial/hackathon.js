/* IndustryBridge · trial: the sample problem that nobody on the list fits, and who hands in an entry for it.
 * All made up. The people and companies in the sample do machine vision, soldering and factory automation, so this problem is about
 * something else on purpose: the Matchmaker's own scores stay low (trial/tools/record.mjs stops when they do not).
 * The two demo teams follow a fixed rule: they enter as soon as the company publishes the hackathon, so a visitor
 * does not wait weeks. The third entry is the sample a visitor on the student side can fill in with one click.
 */
export const HARD = {
  key: 'FAC-16', title: 'New line workers cannot read our safety notices',
  description: 'About 60 of our 140 line workers come from Nepal, Bangladesh and Myanmar. Our safety notices are on paper, in Malay and English only, and they change about twice a month. '
    + 'Last quarter three new workers cleaned a tray with the wrong chemical because they guessed from the picture. Nobody was hurt. '
    + 'Today a supervisor explains with hand signs, and we never know who understood. Phones stay in the lockers during the shift, but every worker has one at the hostel. '
    + 'We want everybody to understand a new notice before the next shift, and we want to see who did not, without buying a big system.',
};

/* The sample problem for the partner hunt (hunt.js): it needs a kind of company that is not on the list, so a crew of agents looks
 * for one on the web. The companies it finds are real and only shown. */
export const HUNTED = {
  key: 'FAC-17', title: 'Static from our old floor is killing chips',
  description: 'About 1 in 300 chips now fails after packing, and the lab says that static electricity killed them. The epoxy floor in our packing hall is twelve years old and worn through on the walkways. '
    + 'Our meter shows that it no longer leads the charge away, and people get small shocks from the trolleys. Wrist straps and new mats helped a little. '
    + 'We need a floor of about 900 square metres that leads static away for years, laid in parts so that packing never stops for longer than a weekend, and somebody who measures it afterwards and then once a year.',
};

export const ENTRIES = [
  { team: 'Team Faham (demo)', members: ['Tan Jia Hui', 'Arjun Nair', 'Farah Hanim Zulkifli'], title: 'Hear It First',
    description: 'The supervisor photographs a notice and the app splits it into short steps. One volunteer per language records the steps by voice, so no machine translation decides about safety. '
      + 'Workers open a link at the hostel, listen in Nepali, Bengali or Burmese, and tap the right one of three pictures at the end. The supervisor sees who listened and who tapped wrong. '
      + 'We tried it with 14 international students who speak no Malay: 13 did the right thing after listening, 5 of 14 with the paper notice. Recording one notice took a volunteer 11 minutes. '
      + 'Not tried yet: a real factory, and a day when no volunteer is free. The code is in the repository.' },
  { team: 'Team Papan (demo)', members: ['Lee Wen Jie', 'Nurul Izzah Mohd Noor'], title: 'Picture Board',
    description: 'No phone and no app. We drew the twelve most common safety rules as large picture signs with one colour for each chemical, made for the office printer and hung at the machine. '
      + 'In a survey 16 of 20 students understood the signs without any text. A sign costs about RM 4. '
      + 'A new notice still needs somebody to draw a picture, which took us about an hour, and the board does not show who understood it.' },
];

/** The student side: filled into the form with one click, sent only when the visitor presses Submit. */
export const SAMPLE_ENTRY = { title: 'Buddy Card', app_url: '',
  description: 'A new notice goes to one buddy in each language group first, as a short voice message in simple English. The buddy explains it at the hostel in the own language. '
    + 'Before the next shift every worker holds a card to a tablet at the gate and answers one picture question. Green means go in, red means that the buddy explains it again, and the supervisor sees the list. '
    + 'We played it through with 18 students in five languages: the new rule reached everybody in one evening, and the question caught two people who had misunderstood it. The tablet costs about RM 600 and works without internet. '
    + 'Open question: a buddy who explains it wrongly gives the whole group the same mistake, so somebody else has to write the question.' };
