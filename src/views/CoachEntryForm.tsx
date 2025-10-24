import React, { useState, useEffect } from 'react';
import { collection, getDocs, addDoc, writeBatch, doc, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { X, Plus, Trash2, Save, Loader as Loader2, Users, Calendar, CircleCheck as CheckCircle } from 'lucide-react';
import { calculateAgeCategory } from '../utils/categoryUtils';
import { isEligibleForEvent } from '../utils/eventValidation';
import { School, TrackEvent } from '../types';

interface AthleteFormData {
  tempId: string;
  name: string;
  dateOfBirth: string;
  gender: 'M' | 'F';
  ageCategory: string;
  events: { tempId: string; eventId: string }[];
}

interface RelayEntryData {
  tempId: string;
  gender: 'M' | 'F';
  ageGroup: string;
  eventName: string;
}

export function CoachEntryForm() {
  const [coachName, setCoachName] = useState('');
  const [selectedSchoolId, setSelectedSchoolId] = useState('');
  const [schools, setSchools] = useState<School[]>([]);
  const [trackEvents, setTrackEvents] = useState<TrackEvent[]>([]);
  const [athletesData, setAthletesData] = useState<AthleteFormData[]>([]);
  const [relayEntries, setRelayEntries] = useState<RelayEntryData[]>([]);
  const [activeTab, setActiveTab] = useState<'individual' | 'relay'>('individual');
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [submissionMessage, setSubmissionMessage] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [meetName, setMeetName] = useState('');

  // Define events by age category
  const eventsByAgeCategory = {
    'U9': ['80m', '150m', 'CBT'],
    'U11': ['100m', '200m', 'CBT', '800m', '1200m', 'High Jump', 'Long Jump', 'Shot Put'],
    'U13': ['100m', '200m', '400m', '800m', '1200m', 'High Jump', 'Long Jump', 'Shot Put'],
    'U15': ['100m', '200m', '400m', '800m', '1200m', 'High Jump', 'Long Jump', 'Shot Put'],
    'Open': []
  };

  // Define relay events by age category
  const relayEventsByAgeCategory = {
    'U9': ['4x100m Relay'],
    'U11': ['4x100m Relay'],
    'U13': ['4x100m Relay', 'Medley Relay'],
    'U15': ['4x100m Relay', 'Medley Relay'],
    'Open': ['Medley Relay']
  };

  // Distance and field events that should convert to Open category
  const openCategoryEvents = ['800m', '1200m', 'High Jump', 'Long Jump', 'Shot Put'];

  // Fetch schools and events from Firestore
  useEffect(() => {
    const fetchData = async () => {
      setInitialLoading(true);
      try {
        const schoolsSnapshot = await getDocs(collection(db, 'schools'));
        const schoolsData = schoolsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as School));
        setSchools(schoolsData);

        const eventsSnapshot = await getDocs(collection(db, 'events'));
        const eventsData = eventsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as TrackEvent));
        setTrackEvents(eventsData);
      } catch (error) {
        console.error('Error fetching data:', error);
        setSubmissionMessage('Failed to load necessary data. Please refresh the page and try again.');
      } finally {
        setInitialLoading(false);
      }
    };
    fetchData();
  }, []);

  // Fetch meet name from Firebase
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'meetName'),
      (docSnapshot) => {
        if (docSnapshot.exists()) {
          const name = docSnapshot.data()?.data?.value || docSnapshot.data()?.value || '';
          setMeetName(name);
        } else {
          setMeetName('');
        }
      },
      (error) => {
        console.error('Error fetching meet name:', error);
        setMeetName('');
      }
    );

    return () => unsubscribe();
  }, []);

  // Handle adding a new athlete section
  const handleAddAthlete = () => {
    setAthletesData([
      ...athletesData,
      {
        tempId: Date.now().toString(),
        name: '',
        dateOfBirth: '',
        gender: 'M',
        ageCategory: '',
        events: [],
      },
    ]);
  };

  // Handle adding a new relay entry
  const handleAddRelayEntry = () => {
    setRelayEntries([
      ...relayEntries,
      {
        tempId: Date.now().toString(),
        gender: 'M',
        ageGroup: 'U9',
        eventName: '',
      },
    ]);
  };

  // Handle removing an athlete section
  const handleRemoveAthlete = (tempId: string) => {
    setAthletesData(athletesData.filter(athlete => athlete.tempId !== tempId));
  };

  // Handle removing a relay entry
  const handleRemoveRelayEntry = (tempId: string) => {
    setRelayEntries(relayEntries.filter(entry => entry.tempId !== tempId));
  };

  // Handle athlete detail changes
  const handleAthleteChange = (tempId: string, field: keyof AthleteFormData, value: string) => {
    setAthletesData(
      athletesData.map(athlete => {
        if (athlete.tempId === tempId) {
          const updatedAthlete = { ...athlete, [field]: value };
          if (field === 'dateOfBirth' && value) {
            updatedAthlete.ageCategory = calculateAgeCategory(value);
          }
          return updatedAthlete;
        }
        return athlete;
      })
    );
  };

  // Handle relay entry changes
  const handleRelayEntryChange = (tempId: string, field: keyof RelayEntryData, value: string) => {
    setRelayEntries(
      relayEntries.map(entry => {
        if (entry.tempId === tempId) {
          return { ...entry, [field]: value };
        }
        return entry;
      })
    );
  };

  // Handle adding an event for a specific athlete
  const handleAddEvent = (athleteTempId: string) => {
    setAthletesData(
      athletesData.map(athlete => {
        if (athlete.tempId === athleteTempId) {
          return {
            ...athlete,
            events: [...athlete.events, { tempId: Date.now().toString(), eventId: '' }],
          };
        }
        return athlete;
      })
    );
  };

  // Handle removing an event for a specific athlete
  const handleRemoveEvent = (athleteTempId: string, eventTempId: string) => {
    setAthletesData(
      athletesData.map(athlete => {
        if (athlete.tempId === athleteTempId) {
          return {
            ...athlete,
            events: athlete.events.filter(event => event.tempId !== eventTempId),
          };
        }
        return athlete;
      })
    );
  };

  // Handle event selection change for a specific athlete's event
  const handleEventChange = (athleteTempId: string, eventTempId: string, eventId: string) => {
    setAthletesData(
      athletesData.map(athlete => {
        if (athlete.tempId === athleteTempId) {
          return {
            ...athlete,
            events: athlete.events.map(event =>
              event.tempId === eventTempId ? { ...event, eventId } : event
            ),
          };
        }
        return athlete;
      })
    );
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSubmissionMessage('');

    // Validation
    if (!coachName.trim()) {
      setSubmissionMessage('Please enter your name.');
      setLoading(false);
      return;
    }

    if (!selectedSchoolId) {
      setSubmissionMessage('Please select your school.');
      setLoading(false);
      return;
    }


    if (athletesData.length === 0 && relayEntries.length === 0) {
      setSubmissionMessage('Please add at least one athlete or relay entry.');
      setLoading(false);
      return;
    }

    // Validate each athlete
    for (let i = 0; i < athletesData.length; i++) {
      const athlete = athletesData[i];
      if (!athlete.name.trim()) {
        setSubmissionMessage(`Please enter a name for Athlete ${i + 1}.`);
        setLoading(false);
        return;
      }
      if (!athlete.dateOfBirth) {
        setSubmissionMessage(`Please enter a date of birth for ${athlete.name}.`);
        setLoading(false);
        return;
      }
      for (let j = 0; j < athlete.events.length; j++) {
        if (!athlete.events[j].eventId) {
          setSubmissionMessage(`Please select an event for ${athlete.name}'s entry ${j + 1}.`);
          setLoading(false);
          return;
        }
      }
    }

    try {
      const batch = writeBatch(db);
      const submissionTimestamp = new Date();

      // Process individual athlete entries
      for (const athlete of athletesData) {
        // Create athlete document
        const athleteDocRef = doc(collection(db, 'coachSubmissions_athletes'));
        const athleteData = {
          coachName: coachName.trim(),
          schoolId: selectedSchoolId.trim(),
          name: athlete.name.trim(),
          dateOfBirth: athlete.dateOfBirth,
          gender: athlete.gender,
          submittedAt: submissionTimestamp,
        };
        batch.set(athleteDocRef, athleteData);

        // Create entry documents for this athlete
        for (const eventEntry of athlete.events) {
          const entryDocRef = doc(collection(db, 'coachSubmissions_entries'));
          const entryData = {
            athleteId: athleteDocRef.id,
            eventId: eventEntry.eventId,
            submittedAt: submissionTimestamp,
          };
          batch.set(entryDocRef, entryData);
        }
      }

      // Process relay entries
      for (const relayEntry of relayEntries) {
        // Create a relay entry document
        const relayDocRef = doc(collection(db, 'coachSubmissions_entries'));
        const relayData = {
          athleteId: selectedSchoolId.trim(), // Use school name as athlete ID for relay
          eventId: relayEntry.eventName,
          gender: relayEntry.gender,
          ageGroup: relayEntry.ageGroup,
          submittedAt: submissionTimestamp,
          isRelay: true,
        };
        batch.set(relayDocRef, relayData);
      }

      await batch.commit();

      setSubmissionMessage('Entries submitted successfully! Your submissions will be reviewed and processed by the meet administrators.');
      setIsSubmitted(true);
      
      // Clear form
      setCoachName('');
      setSelectedSchoolId('');
      setAthletesData([]);
      setRelayEntries([]);

    } catch (error) {
      console.error('Error submitting entries:', error);
      setSubmissionMessage('Failed to submit entries. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Reset form to allow new submission
  const handleNewSubmission = () => {
    setIsSubmitted(false);
    setSubmissionMessage('');
  };

  if (initialLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-3">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">Loading form data...</p>
        </div>
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-3 sm:p-6">
        <div className="max-w-md mx-auto bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 sm:p-8 text-center">
          <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mb-4">
            Submission Successful!
          </h1>
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400 mb-6">
            Your athlete entries have been submitted successfully. The meet administrators 
            will review and process your submissions.
          </p>
          <button
            onClick={handleNewSubmission}
            className="px-4 sm:px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium text-sm sm:text-base"
          >
            Submit Another Entry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="p-2 sm:p-6">
        <div className="max-w-4xl mx-auto bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 sm:p-8">
          <div className="mb-6">
            <div className="flex flex-col items-center gap-4">
              <h1 className="text-2xl sm:text-3xl font-bold text-blue-600 dark:text-blue-400">
                TrackMaster Pro
              </h1>
              <div className="flex flex-col sm:flex-row items-center gap-4 w-full justify-center">
                <div className="flex items-center">
                  <Users className="w-6 h-6 text-blue-600 mr-2" />
                  <Calendar className="w-6 h-6 text-green-600 mr-3" />
                  <h2 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">
                    Registration Form
                  </h2>
                </div>
                {meetName && (
                  <div className="px-4 py-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                    <p className="text-base sm:text-lg font-semibold text-blue-800 dark:text-blue-200">
                      {meetName}
                    </p>
                  </div>
                )}
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 text-center">
                Submit athlete entries for the track and field meet
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            {/* Coach Details */}
            <div className="mb-4 sm:mb-8 p-3 sm:p-6 border border-gray-200 dark:border-gray-700 rounded-lg bg-blue-50 dark:bg-blue-900/20">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label htmlFor="coachName" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Coach Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="coachName"
                    value={coachName}
                    onChange={(e) => setCoachName(e.target.value)}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-700 dark:text-white"
                    placeholder="Enter your full name"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="school" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Your School <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="school"
                    value={selectedSchoolId}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-700 dark:text-white"
                    placeholder="Enter your school name"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Athletes and Entries */}
            <div className="mb-4 sm:mb-8 p-3 sm:p-6 border border-gray-200 dark:border-gray-700 rounded-lg">
              {/* Tab Selection */}
              <div className="flex space-x-1 sm:space-x-2 mb-4 sm:mb-6">
                <button
                  type="button"
                  onClick={() => setActiveTab('individual')}
                  className={`flex-1 px-2 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-lg ${
                    activeTab === 'individual'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                  }`}
                >
                  Individual Events
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('relay')}
                  className={`flex-1 px-2 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-lg ${
                    activeTab === 'relay'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                  }`}
                >
                  Relay Events
                </button>
              </div>

              {activeTab === 'individual' && athletesData.length === 0 && (
                <div className="text-center py-4 sm:py-8 text-gray-500 dark:text-gray-400">
                  <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p className="mb-4 text-sm sm:text-base">No athletes added yet. Click "Add Athlete" to begin.</p>
                </div>
              )}

              {activeTab === 'relay' && relayEntries.length === 0 && (
                <div className="text-center py-4 sm:py-8 text-gray-500 dark:text-gray-400">
                  <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p className="mb-4 text-sm sm:text-base">No relay entries added yet. Click "Add Relay Entry" to begin.</p>
                </div>
              )}

              {activeTab === 'individual' && athletesData.map((athlete, athleteIndex) => (
                <div key={athlete.tempId} className="mb-4 sm:mb-6 p-3 sm:p-4 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 relative">
                  <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">
                      Athlete {athleteIndex + 1}
                      {athlete.name && (
                        <span className="text-blue-600 dark:text-blue-400 ml-2">- {athlete.name}</span>
                      )}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveAthlete(athlete.tempId)}
                      className="text-red-500 hover:text-red-700 p-1"
                      title="Remove Athlete"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">
                    <div>
                      <label htmlFor={`athleteName-${athlete.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id={`athleteName-${athlete.tempId}`}
                        value={athlete.name}
                        onChange={(e) => handleAthleteChange(athlete.tempId, 'name', e.target.value)}
                        className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        placeholder="Enter athlete's full name"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor={`dob-${athlete.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Date of Birth <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        id={`dob-${athlete.tempId}`}
                        value={athlete.dateOfBirth}
                        onChange={(e) => handleAthleteChange(athlete.tempId, 'dateOfBirth', e.target.value)}
                        className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor={`gender-${athlete.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Gender <span className="text-red-500">*</span>
                      </label>
                      <select
                        id={`gender-${athlete.tempId}`}
                        value={athlete.gender}
                        onChange={(e) => handleAthleteChange(athlete.tempId, 'gender', e.target.value as 'M' | 'F')}
                        className="w-full px-3 py-2 text-sm sm:text-base border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        required
                      >
                        <option value="M">Male</option>
                        <option value="F">Female</option>
                      </select>
                    </div>
                  </div>

                  {athlete.ageCategory && (
                    <div className="mb-3 sm:mb-4 p-2 sm:p-3 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                      <p className="text-xs sm:text-sm text-blue-800 dark:text-blue-200">
                        <strong>Calculated Age Category:</strong> {athlete.ageCategory}
                      </p>
                    </div>
                  )}

                  {/* Athlete Events */}
                  <div className="mb-3 sm:mb-4">
                    <h4 className="text-sm sm:text-md font-medium text-gray-800 dark:text-gray-200 mb-2 sm:mb-3">
                      Events for {athlete.name || 'this athlete'}
                    </h4>
                    
                    {athlete.events.length === 0 && (
                      <div className="text-center py-3 sm:py-4 text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-600 rounded-lg">
                        <Calendar className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p className="text-xs sm:text-sm">No events added yet.</p>
                      </div>
                    )}

                    {athlete.events.map((eventEntry, eventIndex) => {
                      // Get eligible events based on age category
                      let eligibleEvents: string[] = [];
                      
                      if (athlete.ageCategory) {
                        // Get events for the athlete's current age category
                        const categoryEvents = eventsByAgeCategory[athlete.ageCategory as keyof typeof eventsByAgeCategory] || [];
                        
                        // If athlete is in Open category, show all Open events
                        if (athlete.ageCategory === 'Open') {
                          eligibleEvents = [...categoryEvents, ...openCategoryEvents];
                        } else {
                          // For other categories, show category events plus Open events
                          eligibleEvents = [...categoryEvents, ...openCategoryEvents];
                        }
                        
                        // Remove duplicates
                        eligibleEvents = [...new Set(eligibleEvents)];
                      }

                      return (
                        <div key={eventEntry.tempId} className="flex items-center space-x-2 mb-2">
                          <div className="flex-1">
                            <select
                              value={eventEntry.eventId}
                              onChange={(e) => handleEventChange(athlete.tempId, eventEntry.tempId, e.target.value)}
                              className="w-full px-2 sm:px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                              required
                            >
                              <option value="">Select an event</option>
                              {eligibleEvents.map(event => (
                                <option key={event} value={event}>
                                  {`${athlete.gender === 'M' ? 'Boys' : 'Girls'} ${openCategoryEvents.includes(event) ? 'Open' : (athlete.ageCategory === 'Open' ? 'Open' : athlete.ageCategory)} - ${event}`}
                                </option>
                              ))}
                            </select>
                            {eligibleEvents.length === 0 && (
                              <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                                Please select a date of birth to see available events
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveEvent(athlete.tempId, eventEntry.tempId)}
                            className="text-red-500 hover:text-red-700 p-1"
                            title="Remove Event"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => handleAddEvent(athlete.tempId)}
                      className="mt-2 sm:mt-3 flex items-center px-3 sm:px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-xs sm:text-sm"
                    >
                      <Plus className="w-4 h-4 mr-2" /> Add Event
                    </button>
                  </div>
                </div>
              ))}

              {activeTab === 'relay' && relayEntries.map((relayEntry, entryIndex) => (
                <div key={relayEntry.tempId} className="mb-4 sm:mb-6 p-3 sm:p-4 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 relative">
                  <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <h3 className="text-base sm:text-lg font-medium text-gray-900 dark:text-white">
                      Relay Entry {entryIndex + 1}
                      {relayEntry.eventName && (
                        <span className="text-blue-600 dark:text-blue-400 ml-2">- {relayEntry.eventName}</span>
                      )}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveRelayEntry(relayEntry.tempId)}
                      className="text-red-500 hover:text-red-700 p-1"
                      title="Remove Relay Entry"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">
                    <div>
                      <label htmlFor={`relayGender-${relayEntry.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Gender <span className="text-red-500">*</span>
                      </label>
                      <select
                        id={`relayGender-${relayEntry.tempId}`}
                        value={relayEntry.gender}
                        onChange={(e) => handleRelayEntryChange(relayEntry.tempId, 'gender', e.target.value as 'M' | 'F')}
                        className="w-full px-2 sm:px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        required
                      >
                        <option value="M">Boys</option>
                        <option value="F">Girls</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`relayAgeGroup-${relayEntry.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Age Group <span className="text-red-500">*</span>
                      </label>
                      <select
                        id={`relayAgeGroup-${relayEntry.tempId}`}
                        value={relayEntry.ageGroup}
                        onChange={(e) => handleRelayEntryChange(relayEntry.tempId, 'ageGroup', e.target.value)}
                        className="w-full px-2 sm:px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        required
                      >
                        <option value="U9">Under 9</option>
                        <option value="U11">Under 11</option>
                        <option value="U13">Under 13</option>
                        <option value="U15">Under 15</option>
                        <option value="Open">Open</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`relayEvent-${relayEntry.tempId}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Relay Event <span className="text-red-500">*</span>
                      </label>
                      <select
                        id={`relayEvent-${relayEntry.tempId}`}
                        value={relayEntry.eventName}
                        onChange={(e) => handleRelayEntryChange(relayEntry.tempId, 'eventName', e.target.value)}
                        className="w-full px-2 sm:px-3 py-2 text-xs sm:text-sm border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        required
                      >
                        <option value="">Select a relay event</option>
                        {relayEventsByAgeCategory[relayEntry.ageGroup as keyof typeof relayEventsByAgeCategory]?.map(event => (
                          <option key={event} value={event}>
                            {`${relayEntry.gender === 'M' ? 'Boys' : 'Girls'} ${relayEntry.ageGroup} - ${event}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}

              {activeTab === 'individual' && (
                <button
                  type="button"
                  onClick={handleAddAthlete}
                  className="w-full flex items-center justify-center px-3 sm:px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm sm:text-lg font-medium"
                >
                  <Plus className="w-5 h-5 mr-2" /> Add Athlete
                </button>
              )}

              {activeTab === 'relay' && (
                <button
                  type="button"
                  onClick={handleAddRelayEntry}
                  className="w-full flex items-center justify-center px-3 sm:px-4 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm sm:text-lg font-medium"
                >
                  <Plus className="w-5 h-5 mr-2" /> Add Relay Entry
                </button>
              )}
            </div>

            {submissionMessage && (
              <div className={`p-3 sm:p-4 mb-4 sm:mb-6 rounded-lg text-center text-sm sm:text-base ${
                submissionMessage.includes('successfully') || submissionMessage.includes('Successful')
                  ? 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300' 
                  : 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300'
              }`}>
                {submissionMessage}
              </div>
            )}

            <div className="text-center">
              <button
                type="submit"
                className="flex items-center justify-center mx-auto px-4 sm:px-8 py-3 bg-blue-700 text-white rounded-lg hover:bg-blue-800 text-lg sm:text-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={loading || (athletesData.length === 0 && relayEntries.length === 0)}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-6 h-6 mr-3 animate-spin" /> 
                    Submitting...
                  </>
                ) : (
                  <>
                    <Save className="w-6 h-6 mr-3" />
                    Submit Entries
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
