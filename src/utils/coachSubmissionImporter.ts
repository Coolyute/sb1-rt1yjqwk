import { collection, getDocs, writeBatch, query, where, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { School, Athlete, TrackEvent, RelayEntriesMap, AgeCategory } from '../types';
import { assignBibNumber } from './bibNumberUtils';
import { calculateAgeCategory } from './categoryUtils';
import { isDistanceEvent, isEligibleForEvent } from './eventValidation';
import { ensureBibNumberConsistency } from './athleteUtils';

interface CoachSubmittedAthlete {
  id: string; // Firestore document ID
  coachName: string;
  schoolId: string;
  name: string;
  dateOfBirth: string;
  gender: 'M' | 'F';
  submittedAt: any; // Firebase timestamp
}

interface CoachSubmittedEntry {
  id: string; // Firestore document ID
  athleteId: string; // Refers to CoachSubmittedAthlete.id
  eventId: string;
  gender?: string; // For relay entries
  ageGroup?: string; // For relay entries
  isRelay?: boolean; // Flag to identify relay entries
  submittedAt: any; // Firebase timestamp
}

export interface ImportResult {
  success: boolean;
  message: string;
  details: {
    athletesProcessed: number;
    entriesProcessed: number;
    newSchools: number;
    newEvents: number;
    newAthletes: number;
    updatedAthletes: number;
  };
}

export async function importCoachSubmissions(
  currentSchools: School[],
  currentAthletes: Athlete[],
  currentTrackEvents: TrackEvent[],
  currentRelayEntries: RelayEntriesMap
): Promise<{
  updatedSchools: School[];
  updatedAthletes: Athlete[];
  updatedTrackEvents: TrackEvent[];
  updatedRelayEntries: RelayEntriesMap;
  result: ImportResult;
}> {
  const updatedSchools = [...currentSchools];
  const updatedAthletes = [...currentAthletes];
  const updatedTrackEvents = [...currentTrackEvents];
  const updatedRelayEntries = { ...currentRelayEntries };

  const result: ImportResult = {
    success: false,
    message: '',
    details: {
      athletesProcessed: 0,
      entriesProcessed: 0,
      newSchools: 0,
      newEvents: 0,
      newAthletes: 0,
      updatedAthletes: 0
    }
  };

  try {
    // 1. Fetch all coach submissions
    const submittedAthletesSnapshot = await getDocs(collection(db, 'coachSubmissions_athletes'));
    const submittedEntriesSnapshot = await getDocs(collection(db, 'coachSubmissions_entries'));

    const submittedAthletes: CoachSubmittedAthlete[] = submittedAthletesSnapshot.docs.map(d => ({ 
      id: d.id, 
      ...d.data() 
    } as CoachSubmittedAthlete));
    
    const submittedEntries: CoachSubmittedEntry[] = submittedEntriesSnapshot.docs.map(d => ({ 
      id: d.id, 
      ...d.data() 
    } as CoachSubmittedEntry));

    // Separate individual and relay entries
    const individualEntries = submittedEntries.filter(entry => !entry.isRelay);
    const relayEntries = submittedEntries.filter(entry => entry.isRelay);

    // If no submissions, return early
    if (submittedAthletes.length === 0 && submittedEntries.length === 0) {
      result.success = true;
      result.message = 'No new coach submissions found.';
      return {
        updatedSchools,
        updatedAthletes,
        updatedTrackEvents,
        updatedRelayEntries,
        result
      };
    }

    // 2. Create lookup maps for existing local data
    const localSchoolsMap = new Map(updatedSchools.map(s => [s.name.toLowerCase(), s]));
    const localAthletesMap = new Map(updatedAthletes.map(a => [
      `${a.name.toLowerCase()}-${a.dateOfBirth}-${a.gender}-${a.schoolId}`, a
    ]));

    // Create lookup map for submitted entries by athlete ID
    const submittedEntriesByAthleteId = individualEntries.reduce((acc, entry) => {
      if (!acc[entry.athleteId]) {
        acc[entry.athleteId] = [];
      }
      acc[entry.athleteId].push(entry);
      return acc;
    }, {} as Record<string, CoachSubmittedEntry[]>);

    const batch = writeBatch(db);

    // 3. Process each submitted athlete
    for (const submittedAthlete of submittedAthletes) {
      result.details.athletesProcessed++;

      // Find or create school (schoolId is actually the school name from the form)
      const schoolName = submittedAthlete.schoolId; // This is actually the school name
      let school = localSchoolsMap.get(schoolName.toLowerCase());
      
      if (!school) {
        // Create new school
        school = {
          id: `school-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          name: schoolName
        };
        updatedSchools.push(school);
        localSchoolsMap.set(schoolName.toLowerCase(), school);
        result.details.newSchools++;
      }

      // Calculate age category from date of birth
      const ageCategory = calculateAgeCategory(submittedAthlete.dateOfBirth) as AgeCategory;

      // Check if athlete already exists in local data
      const athleteKey = `${submittedAthlete.name.toLowerCase()}-${submittedAthlete.dateOfBirth}-${submittedAthlete.gender}-${school.id}`;
      let existingAthleteInLocal = localAthletesMap.get(athleteKey);

      let athleteToUpdate: Athlete;

      if (existingAthleteInLocal) {
        athleteToUpdate = existingAthleteInLocal;
        result.details.updatedAthletes++;
      } else {
        // Create new athlete
        const newAthlete: Athlete = {
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          name: submittedAthlete.name,
          dateOfBirth: submittedAthlete.dateOfBirth,
          gender: submittedAthlete.gender,
          ageCategory: ageCategory,
          schoolId: school.id,
          events: [],
          personalBests: {},
        };

        // Assign bib number
        const assignedBib = assignBibNumber(newAthlete, school, updatedAthletes);
        if (assignedBib) {
          newAthlete.bibNumber = assignedBib;
        }

        updatedAthletes.push(newAthlete);
        athleteToUpdate = newAthlete;
        localAthletesMap.set(athleteKey, newAthlete);
        result.details.newAthletes++;
      }

      // 4. Process entries for this athlete
      const entriesForThisAthlete = submittedEntriesByAthleteId[submittedAthlete.id] || [];
      for (const entry of entriesForThisAthlete) {
        result.details.entriesProcessed++;

        // Find or create event (eventId is actually the event name from the form)
        const eventName = entry.eventId; // This is actually the event name like "200m"
        
        // Determine the correct age group for the event - distance events are always Open
        const eventAgeGroup = isDistanceEvent(eventName) || 
                             eventName.includes('Jump') || 
                             eventName.includes('Shot') || 
                             eventName.includes('CBT') ? 'Open' : ageCategory;
        
        let event = updatedTrackEvents.find(e => 
          e.name === eventName &&
          e.gender === submittedAthlete.gender &&
          e.ageGroup === eventAgeGroup
        );
        
        if (!event) {
          // Create new event
          event = {
            id: `event-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            name: eventName,
            type: isDistanceEvent(eventName) ? 'track' : 
                  eventName.includes('Jump') || eventName.includes('Shot') || eventName.includes('CBT') ? 'field' : 
                  eventName.includes('Relay') ? 'relay' : 'track',
            gender: submittedAthlete.gender,
            ageGroup: eventAgeGroup
          };
          updatedTrackEvents.push(event);
          result.details.newEvents++;
        }

        // Skip processing if this is a relay event (handled separately)
        if (event.type === 'relay') {
          if (!updatedRelayEntries[event.id]) {
            updatedRelayEntries[event.id] = [];
          }
          if (!updatedRelayEntries[event.id].includes(school.id)) {
            updatedRelayEntries[event.id].push(school.id);
          }
          continue; // Skip to next entry
        }

        // Handle individual events
        // For distance/field events, we need to work with Open category athletes
        if (isDistanceEvent(eventName) || 
            eventName.includes('Jump') || 
            eventName.includes('Shot') || 
            eventName.includes('CBT')) {
          
          // Find or create an Open category version of this athlete
          let openAthleteVersion = updatedAthletes.find(a =>
            a.name === athleteToUpdate.name &&
            a.schoolId === athleteToUpdate.schoolId &&
            a.gender === athleteToUpdate.gender &&
            a.ageCategory === 'Open'
          );

          if (!openAthleteVersion) {
            const newOpenAthlete: Athlete = {
              ...athleteToUpdate,
              id: `${athleteToUpdate.id}-open`,
              ageCategory: 'Open',
              events: [event.name],
            };

            // Assign same bib number as the original athlete
            newOpenAthlete.bibNumber = athleteToUpdate.bibNumber;

            updatedAthletes.push(newOpenAthlete);
            result.details.newAthletes++;
          } else {
            if (!openAthleteVersion.events.includes(event.name)) {
              openAthleteVersion.events.push(event.name);
            }
          }
        } else {
          // For regular events, add to the original athlete
          if (!athleteToUpdate.events.includes(event.name)) {
            athleteToUpdate.events.push(event.name);
          }
        }
      }

      // Add submitted athlete document to batch for deletion
      batch.delete(doc(db, 'coachSubmissions_athletes', submittedAthlete.id));
    }

    // Process relay entries
    for (const relayEntry of relayEntries) {
      result.details.entriesProcessed++;

      // Find or create school (athleteId contains the school name for relay entries)
      const schoolName = relayEntry.athleteId; // For relay entries, athleteId is the school name
      let school = localSchoolsMap.get(schoolName.toLowerCase());
      
      if (!school) {
        // Create new school
        school = {
          id: `school-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          name: schoolName
        };
        updatedSchools.push(school);
        localSchoolsMap.set(schoolName.toLowerCase(), school);
        result.details.newSchools++;
      }

      // Find or create relay event
      const eventName = relayEntry.eventId; // This is the event name like "4x100m Relay"
      const gender = relayEntry.gender || 'M';
      const ageGroup = relayEntry.ageGroup || 'U9';
      
      let event = updatedTrackEvents.find(e => 
        e.name === eventName &&
        e.gender === gender &&
        e.ageGroup === ageGroup &&
        e.type === 'relay'
      );
      
      if (!event) {
        // Create new relay event
        event = {
          id: `event-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          name: eventName,
          type: 'relay',
          gender: gender as 'M' | 'F',
          ageGroup: ageGroup as AgeCategory
        };
        updatedTrackEvents.push(event);
        result.details.newEvents++;
      }

      // Add school to relay entries
      if (!updatedRelayEntries[event.id]) {
        updatedRelayEntries[event.id] = [];
      }
      if (!updatedRelayEntries[event.id].includes(school.id)) {
        updatedRelayEntries[event.id].push(school.id);
      }
    }

    // Add all submitted entry documents to batch for deletion
    for (const entry of submittedEntries) {
      batch.delete(doc(db, 'coachSubmissions_entries', entry.id));
    }

    // 5. Ensure bib number consistency across all athlete variants
    const finalAthletes = ensureBibNumberConsistency(updatedAthletes);

    // 6. Commit the batch to clear processed submissions from Firebase
    if (submittedAthletes.length > 0 || submittedEntries.length > 0) {
      await batch.commit();
    }

    result.success = true;
    result.message = `Successfully imported ${result.details.athletesProcessed} athletes with ${individualEntries.length} individual entries and ${relayEntries.length} relay entries. Added ${result.details.newAthletes} new athletes and updated ${result.details.updatedAthletes} existing athletes.`;

    return {
      updatedSchools,
      updatedAthletes: finalAthletes,
      updatedTrackEvents,
      updatedRelayEntries,
      result
    };

  } catch (error) {
    console.error('Error importing coach submissions:', error);
    result.success = false;
    result.message = `Failed to import coach submissions: ${error instanceof Error ? error.message : 'Unknown error'}`;
    
    return {
      updatedSchools,
      updatedAthletes,
      updatedTrackEvents,
      updatedRelayEntries,
      result
    };
  }
}

// Function to check if there are pending coach submissions
export async function checkPendingSubmissions(): Promise<{
  hasPendingSubmissions: boolean;
  athleteCount: number;
  entryCount: number;
  relayEntryCount: number;
}> {
  try {
    const submittedAthletesSnapshot = await getDocs(collection(db, 'coachSubmissions_athletes'));
    const submittedEntriesSnapshot = await getDocs(collection(db, 'coachSubmissions_entries'));

    // Count relay entries (entries with isRelay: true)
    const relayEntries = submittedEntriesSnapshot.docs.filter(doc => doc.data().isRelay === true);
    const individualEntries = submittedEntriesSnapshot.docs.filter(doc => doc.data().isRelay !== true);

    return {
      hasPendingSubmissions: submittedAthletesSnapshot.size > 0 || submittedEntriesSnapshot.size > 0,
      athleteCount: submittedAthletesSnapshot.size,
      entryCount: individualEntries.length,
      relayEntryCount: relayEntries.length
    };
  } catch (error) {
    console.error('Error checking pending submissions:', error);
    return {
      hasPendingSubmissions: false,
      athleteCount: 0,
      entryCount: 0,
      relayEntryCount: 0
    };
  }
}