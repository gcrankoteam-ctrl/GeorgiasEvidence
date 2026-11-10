// Current Regular Shifts defaults, checked 10 November 2026.
// Private server configuration. Never serve this file as a public asset.
const rosterDefaults=[
  {
    "weekday": 1,
    "worker": "Hannah",
    "time": "08:00",
    "hours": 6.5
  },
  {
    "weekday": 2,
    "worker": "Ela",
    "time": "07:45",
    "hours": 10
  },
  {
    "weekday": 2,
    "worker": "Mr Pea",
    "time": "14:30",
    "hours": 2
  },
  {
    "weekday": 3,
    "worker": "Ruby",
    "time": "08:00",
    "hours": 4.5
  },
  {
    "weekday": 4,
    "worker": "Fab",
    "time": "17:00",
    "hours": 2
  },
  {
    "weekday": 5,
    "worker": "Freya",
    "time": "07:00",
    "hours": 5
  },
  {
    "weekday": 6,
    "worker": "Ela",
    "time": "09:00",
    "hours": 10
  },
  {
    "weekday": 7,
    "worker": "Ruby",
    "time": "08:00",
    "hours": 5.5
  },
  {
    "weekday": 3,
    "worker": "Rebecca",
    "time": "14:30",
    "hours": 1
  }
];
export function withRegularShiftDefaults(action,result){
 if(!result||typeof result!=='object')return result;
 if(action==='SUPPORT_APP_calendarMonth')return {...result,regularShifts:Array.isArray(result.regularShifts)?result.regularShifts:rosterDefaults};
 if(action==='SUPPORT_APP_data'&&result.calendar)return {...result,calendar:{...result.calendar,regularShifts:Array.isArray(result.calendar.regularShifts)?result.calendar.regularShifts:rosterDefaults}};
 return result;
}
