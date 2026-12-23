/* IndustryBridge · trial: the sample problem that hardly anybody on the list fits, and who hands in an entry for it.
 * All made up. The two demo teams follow a fixed rule: they enter as soon as the company publishes the hackathon, so a visitor
 * does not wait weeks. The third entry is the sample a visitor on the student side can fill in with one click.
 */
export const HARD = {
  key: 'FAC-16', title: 'Cold-room pump stops at night and nobody knows until morning',
  description: 'We keep our glue and photo film in a cold room at 5 degrees. The pump that moves the cold water has stopped without warning three times this year, always at night. '
    + 'The last time we threw away material worth RM 38,000. Once a week a technician listens to the pump and writes in a notebook what he hears. '
    + 'We have that notebook and two years of hourly room temperatures, but no sensor on the pump. The room is noisy and has no network cable. '
    + 'We want a warning before the pump stops, cheap enough to repeat it on four more pumps.',
};

export const ENTRIES = [
  { team: 'Team Sejuk (demo)', members: ['Tan Jia Hui', 'Arjun Nair', 'Farah Hanim Zulkifli'], title: 'Pump Ear',
    description: 'A clip-on listener for the pump. A vibration sensor and a microphone on a RM 85 board record ten seconds every five minutes. The first healthy week becomes the pump\'s own normal; after that the board compares each recording with it, on the board itself, and sends one phone message over the mobile network when the sound drifts for an hour. '
      + 'We tried it for nine days on two canteen fridge pumps and on one old pump whose bearing we loosened on purpose: the warning came 26 hours before that pump stalled, with one false alarm when a trolley hit the pipe. '
      + 'Not tried yet: a room at 5 degrees, and a pump that fails for another reason than its bearing. Parts list, wiring and code are in the repository.' },
  { team: 'Team Nota (demo)', members: ['Lee Wen Jie', 'Nurul Izzah Mohd Noor'], title: 'Cold Room Logbook',
    description: 'No new hardware. The technician photographs the notebook page, the app reads the handwriting and puts the notes on one chart with the hourly room temperature. When the temperature climbs faster than on any normal night, the app sends an email to the shift leader. '
      + 'On made-up data for two years it noticed two of three stops, about three hours after the pump had already stopped, so it saves the material but does not warn before the pump fails. '
      + 'The handwriting was read correctly on 31 of 40 lines. Simple to start tomorrow, costs nothing per pump.' },
];

/** The student side: filled into the form with one click, sent only when the visitor presses Submit. */
export const SAMPLE_ENTRY = { title: 'Current Watch', app_url: '',
  description: 'We never touch the pump. A RM 60 clamp goes around its power cable and measures the current once a second. A pump that starts to stick draws more current and starts more often, and this shows days before anyone hears it. '
    + 'A small model on the clamp\'s board learns the normal pattern for one week and turns a lamp at the door yellow, then red, and sends a phone message. '
    + 'We tested it on a water pump in our lab: with the outlet slowly blocked, yellow came 40 minutes before the pump switched itself off, and there was no false alarm in five days. '
    + 'Four more pumps need four more clamps and no new wiring. Open question: how to tell a sticking pump from a warm day, when the pump also works harder.' };
