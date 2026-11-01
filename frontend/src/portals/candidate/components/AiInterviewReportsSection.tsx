import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { candidateApi } from '../lib/api';
import { candidateQueryKeys } from '../lib/queryKeys';
import { CandidateImprovementReportResponse } from '../lib/types';
import { Link } from 'react-router-dom';

export const AiInterviewReportsSection: React.FC = () => {
  const { data: interviewReports = [] } = useQuery({
    queryKey: candidateQueryKeys.aiInterviewReports,
    queryFn: () => candidateApi.getCandidateAiInterviewReports(),
  });

  return (
    <section className="bg-white border border-[#E8DFD4] rounded-2xl overflow-hidden shadow-xs">
      <div className="p-5 sm:px-6 border-b border-[#FAF6F1] flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-[#1B1A17]">AI Interview Reports</h2>
          <p className="text-xs text-[#5C564E] mt-0.5">Your private improvement reports and processing status</p>
        </div>
        <Link to="/candidate/interview" className="text-xs font-semibold text-[#C2410C]">
          Practice interview <ArrowRight className="inline w-3.5 h-3.5" />
        </Link>
      </div>
      {interviewReports.length === 0 ? (
        <p className="p-6 text-sm text-[#8C827A]">Submitted interview reports will appear here.</p>
      ) : (
        <ul className="divide-y divide-[#FAF6F1]">
          {interviewReports.slice(0, 5).map((report: CandidateImprovementReportResponse) => (
            <li key={report.sessionId} className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#1B1A17]">
                  {report.mode === 'RECRUITER_L1' ? 'Recruiter-invited interview' : 'Practice interview'}
                </p>
                <p className="text-xs text-[#5C564E] mt-1">
                  {report.status === 'COMPLETED'
                    ? report.headlineSummary
                    : report.status === 'FAILED'
                      ? 'Report unavailable'
                      : 'Report processing after answer transcription'}
                </p>
              </div>
              <Link
                to={`/candidate/interview/${report.sessionId}`}
                className="text-xs font-semibold text-[#C2410C] whitespace-nowrap"
              >
                {report.status === 'COMPLETED' ? 'View report' : 'View status'}{' '}
                <ArrowRight className="inline w-3.5 h-3.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
