import React, { useState, useEffect } from 'react';
import { collection, getDocs, writeBatch, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { Trash2, RefreshCw, Users, Download, CheckCircle, AlertCircle } from 'lucide-react';
import { useData } from '../context/DataContext';
import { importCoachSubmissions, checkPendingSubmissions, ImportResult } from '../utils/coachSubmissionImporter';

interface CoachSubmittedAthlete {
  id: string;
  coachName: string;
  schoolId: string;
  name: string;
  dateOfBirth: string;
  gender: 'M' | 'F';
  submittedAt: any;
}

interface CoachSubmittedEntry {
  id: string;
  athleteId: string;
  eventId: string;
  gender?: string; // For relay entries
  ageGroup?: string; // For relay entries
  isRelay?: boolean; // Flag to identify relay entries
  submittedAt: any;
}

export function SubmissionsView() {
  const { 
    schools, 
    setSchools, 
    athletes, 
    setAthletes, 
    trackEvents, 
    setTrackEvents, 
    relayEntries, 
    setRelayEntries 
  } = useData();
  
  const [submissions, setSubmissions] = useState<{
    athletes: CoachSubmittedAthlete[];
    entries: CoachSubmittedEntry[];
    relayEntries: CoachSubmittedEntry[];
  }>({ athletes: [], entries: [], relayEntries: [] });
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [pendingSubmissions, setPendingSubmissions] = useState({
    hasPendingSubmissions: false,
    athleteCount: 0,
    entryCount: 0,
    relayEntryCount: 0
  });
  const [checkingSubmissions, setCheckingSubmissions] = useState(false);

  // Check for pending submissions on component mount
  useEffect(() => {
    checkForPendingSubmissions();
  }, []);

  const checkForPendingSubmissions = async () => {
    setCheckingSubmissions(true);
    try {
      const pending = await checkPendingSubmissions();
      setPendingSubmissions(pending);
    } catch (error) {
      console.error('Error checking pending submissions:', error);
    } finally {
      setCheckingSubmissions(false);
    }
  };

  const handleImportSubmissions = async () => {
    if (!window.confirm(
      'This will import all pending coach submissions into your local data. ' +
      'The submissions will be processed and then removed from the pending queue. ' +
      'Are you sure you want to continue?'
    )) {
      return;
    }

    setIsImporting(true);
    setImportResult(null);

    try {
      const {
        updatedSchools,
        updatedAthletes,
        updatedTrackEvents,
        updatedRelayEntries,
        result
      } = await importCoachSubmissions(
        schools,
        athletes,
        trackEvents,
        relayEntries
      );

      // Update local storage with imported data
      setSchools(updatedSchools);
      setAthletes(updatedAthletes);
      setTrackEvents(updatedTrackEvents);
      setRelayEntries(updatedRelayEntries);

      setImportResult(result);

      // Refresh pending submissions count and table data
      await checkForPendingSubmissions();
      await fetchSubmissions();

    } catch (error) {
      setImportResult({
        success: false,
        message: `Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        details: {
          athletesProcessed: 0,
          entriesProcessed: 0,
          newSchools: 0,
          newEvents: 0,
          newAthletes: 0,
          updatedAthletes: 0
        }
      });
    } finally {
      setIsImporting(false);
    }
  };
  const fetchSubmissions = async () => {
    setLoading(true);
    try {
      const athletesSnapshot = await getDocs(collection(db, 'coachSubmissions_athletes'));
      const entriesSnapshot = await getDocs(collection(db, 'coachSubmissions_entries'));

      const athletes = athletesSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as CoachSubmittedAthlete));

      const allEntries = entriesSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as CoachSubmittedEntry));

      // Separate individual and relay entries
      const individualEntries = allEntries.filter(entry => !entry.isRelay);
      const relayEntries = allEntries.filter(entry => entry.isRelay);

      setSubmissions({ 
        athletes, 
        entries: individualEntries,
        relayEntries
      });
    } catch (error) {
      console.error('Error fetching submissions:', error);
    } finally {
      setLoading(false);
    }
  };

  const clearAllSubmissions = async () => {
    if (!window.confirm('Are you sure you want to clear all pending coach submissions? This action cannot be undone.')) {
      return;
    }

    setClearing(true);
    try {
      const batch = writeBatch(db);

      // Delete all athletes
      submissions.athletes.forEach(athlete => {
        batch.delete(doc(db, 'coachSubmissions_athletes', athlete.id));
      });

      // Delete all entries
      submissions.entries.forEach(entry => {
        batch.delete(doc(db, 'coachSubmissions_entries', entry.id));
      });

      // Delete all relay entries
      if (submissions.relayEntries) {
        submissions.relayEntries.forEach((entry) => {
          batch.delete(doc(db, 'coachSubmissions_entries', entry.id));
        });
      }

      await batch.commit();
      
      // Refresh the data
      await fetchSubmissions();
      await checkForPendingSubmissions();
      
      alert('All pending submissions have been cleared successfully.');
    } catch (error) {
      console.error('Error clearing submissions:', error);
      alert('Failed to clear submissions. Please try again.');
    } finally {
      setClearing(false);
    }
  };

  useEffect(() => {
    fetchSubmissions();
    checkForPendingSubmissions();
  }, []);

  // Create a combined view of athletes with their entries
  const athletesWithEntries = submissions.athletes.map(athlete => {
    const athleteEntries = submissions.entries.filter(entry => entry.athleteId === athlete.id);
    return {
      ...athlete,
      entries: athleteEntries
    };
  });

  return (
    <div className="p-6">
      <div className="mb-6">
        <h2 className="text-3xl font-bold text-gray-900">Coach Submissions</h2>
        <p className="text-gray-600 mt-2">Manage and review coach-submitted athlete entries</p>
      </div>

      {/* Summary Card */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-start">
            <Users className="w-6 h-6 text-blue-500 mr-4 flex-shrink-0 mt-1" />
            <div>
              <h4 className="text-lg font-medium text-blue-800">
                Pending Coach Submissions
              </h4>
              <p className="text-sm text-blue-600 mt-1">
                {checkingSubmissions ? (
                  'Loading submissions...'
                ) : (pendingSubmissions.hasPendingSubmissions) ? (
                  <>
                    {pendingSubmissions.athleteCount > 0 && (
                      <span>{pendingSubmissions.athleteCount} athletes with {pendingSubmissions.entryCount} individual entries</span>
                    )}
                    {pendingSubmissions.athleteCount > 0 && pendingSubmissions.relayEntryCount > 0 && <span> and </span>}
                    {pendingSubmissions.relayEntryCount > 0 && (
                      <span>{pendingSubmissions.relayEntryCount} relay entries</span>
                    )}
                    <span> waiting to be imported</span>
                  </>
                ) : (
                  'No pending submissions found'
                )}
              </p>
            </div>
          </div>
          <div className="flex space-x-3">
            <button
              onClick={() => {
                fetchSubmissions();
                checkForPendingSubmissions();
              }}
              disabled={loading || checkingSubmissions}
              className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${loading || checkingSubmissions ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={handleImportSubmissions}
              disabled={isImporting || !pendingSubmissions.hasPendingSubmissions}
              className="flex items-center px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isImporting ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <Download className="w-5 h-5 mr-2" />
                  Import Submissions
                </>
              )}
            </button>
            <button
              onClick={clearAllSubmissions}
              disabled={clearing || !pendingSubmissions.hasPendingSubmissions}
              className="flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {clearing ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  Clearing...
                </>
              ) : (
                <>
                  <Trash2 className="w-5 h-5 mr-2" />
                  Clear All
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Import Results */}
      {importResult && (
        <div className={`mb-6 p-4 rounded-lg border ${
          importResult.success 
            ? 'bg-green-50 border-green-200' 
            : 'bg-red-50 border-red-200'
        }`}>
          <div className="flex items-start">
            {importResult.success ? (
              <CheckCircle className="w-5 h-5 text-green-600 mr-3 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 mr-3 flex-shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <h5 className={`font-medium ${
                importResult.success 
                  ? 'text-green-800' 
                  : 'text-red-800'
              }`}>
                {importResult.success ? 'Import Successful!' : 'Import Failed'}
              </h5>
              <p className={`text-sm mt-1 ${
                importResult.success 
                  ? 'text-green-700' 
                  : 'text-red-700'
              }`}>
                {importResult.message}
              </p>
              
              {importResult.success && (
                <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">Athletes Processed:</span> {importResult.details.athletesProcessed}
                  </div>
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">Entries Processed:</span> {importResult.details.entriesProcessed}
                  </div>
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">New Athletes:</span> {importResult.details.newAthletes}
                  </div>
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">Updated Athletes:</span> {importResult.details.updatedAthletes}
                  </div>
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">New Schools:</span> {importResult.details.newSchools}
                  </div>
                  <div className="bg-white p-2 rounded">
                    <span className="font-medium">New Events:</span> {importResult.details.newEvents}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Submissions Table */}
      {(athletesWithEntries.length > 0 || submissions.relayEntries?.length > 0) ? (
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          {/* Individual Athletes Table */}
          {athletesWithEntries.length > 0 && (
            <div className="mb-6">
              <h3 className="text-lg font-semibold mb-4 px-6 pt-4">Individual Athletes</h3>
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Coach
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      School
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Athlete
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Gender
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Date of Birth
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Events
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Submitted
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {athletesWithEntries.map((athlete) => (
                    <tr key={athlete.id}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">{athlete.coachName}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{athlete.schoolId}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">{athlete.name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{athlete.gender === 'M' ? 'Male' : 'Female'}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{athlete.dateOfBirth}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-gray-900">
                          {athlete.entries.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {athlete.entries.map((entry, index) => (
                                <span 
                                  key={index}
                                  className="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-800"
                                >
                                  {entry.eventId}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-400 italic">No events</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-500">
                          {athlete.submittedAt?.toDate?.()?.toLocaleDateString() || 'Unknown'}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Relay Entries Table */}
          {submissions.relayEntries?.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold mb-4 px-6 pt-4">Relay Entries</h3>
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      School
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Gender
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Age Group
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Event
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Submitted
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {submissions.relayEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">{entry.athleteId}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{entry.gender === 'M' ? 'Boys' : 'Girls'}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{entry.ageGroup}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{entry.eventId}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-500">
                          {entry.submittedAt?.toDate?.()?.toLocaleDateString() || 'Unknown'}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-md p-8 text-center">
          <Users className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">No Submissions Found</h3>
          <p className="text-gray-500">
            {loading ? 'Loading submissions...' : 'There are currently no pending coach submissions to display.'}
          </p>
        </div>
      )}

      {/* Information Box */}
      <div className="mt-6 p-4 bg-blue-50 rounded-lg">
        <h4 className="text-sm font-medium text-blue-800 mb-2">How it works:</h4>
        <p className="text-sm text-blue-700">
          Coaches submit athlete entries through a separate form. Those submissions are stored in Firebase 
          and displayed here for review. Click "Import Submissions" to process them into your local data. 
          Individual entries will be added to athletes' event lists, and relay entries will be added to the relay entries system.
        </p>
      </div>
    </div>
  );
}