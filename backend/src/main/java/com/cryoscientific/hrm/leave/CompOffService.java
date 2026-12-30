package com.cryoscientific.hrm.leave;

import com.cryoscientific.hrm.attendance.AttendanceDaily;
import com.cryoscientific.hrm.attendance.AttendanceDailyRepository;
import com.cryoscientific.hrm.attendance.CompanyHolidays;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Dynamically computes Comp-Off (Combo Off) earned count & exact dates worked on leave days
 * (Sundays or official company holidays where the employee has a real login punch).
 */
@Service
@RequiredArgsConstructor
public class CompOffService {

    private static final DateTimeFormatter DMY = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final AttendanceDailyRepository attendanceDailyRepository;
    private final LeaveRequestRepository leaveRequestRepository;

    public Map<String, Object> computeForEmployee(String employeeId) {
        if (employeeId == null || employeeId.isBlank()) {
            return empty();
        }
        String empId = employeeId.trim().toUpperCase(Locale.ROOT);
        List<AttendanceDaily> allDaily = attendanceDailyRepository
                .findByInternalEmployeeIdAndDateBetweenOrderByDateDesc(empId, LocalDate.of(2025, 1, 1), LocalDate.now().plusDays(1));

        // Deduplicate by date keeping punched record
        Map<LocalDate, AttendanceDaily> byDate = new TreeMap<>(Comparator.reverseOrder());
        for (AttendanceDaily r : allDaily) {
            if (r.getDate() == null) continue;
            AttendanceDaily prev = byDate.get(r.getDate());
            if (prev == null || (prev.getFirstCheckIn() == null && r.getFirstCheckIn() != null)) {
                byDate.put(r.getDate(), r);
            }
        }

        List<Map<String, Object>> dates = new ArrayList<>();
        for (AttendanceDaily r : byDate.values()) {
            if (r.getFirstCheckIn() == null) continue;
            LocalDate d = r.getDate();
            CompanyHolidays.Holiday holiday = CompanyHolidays.find(d);
            boolean isSunday = d.getDayOfWeek() == DayOfWeek.SUNDAY;
            if (holiday != null || isSunday) {
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("date", d.toString());
                entry.put("displayDate", d.format(DMY));
                entry.put("reason", holiday != null ? holiday.label() : "Sunday");
                dates.add(entry);
            }
        }

        List<LeaveRequest> empLeaves = leaveRequestRepository.findByInternalEmployeeIdOrderByCreatedAtDesc(empId);
        Set<LocalDate> claimedDates = new HashSet<>();
        double used = 0;
        double pending = 0;
        for (LeaveRequest lr : empLeaves) {
            if (lr.getLeaveType() != LeaveRequest.LeaveType.COMPOFF) continue;
            if (lr.getStatus() == LeaveRequest.Status.APPROVED
                    || lr.getStatus() == LeaveRequest.Status.CANCEL_PENDING
                    || lr.getStatus() == LeaveRequest.Status.CANCEL_PENDING_MANAGER) {
                used += Math.max(0, lr.getTotalDays());
                if (lr.getCompOffWorkedDate() != null) claimedDates.add(lr.getCompOffWorkedDate());
            } else if (lr.getStatus() == LeaveRequest.Status.PENDING
                    || lr.getStatus() == LeaveRequest.Status.PENDING_MANAGER) {
                pending += Math.max(0, lr.getTotalDays());
                if (lr.getCompOffWorkedDate() != null) claimedDates.add(lr.getCompOffWorkedDate());
            }
        }

        for (Map<String, Object> entry : dates) {
            LocalDate d = LocalDate.parse(String.valueOf(entry.get("date")));
            entry.put("claimed", claimedDates.contains(d));
        }

        double earned = dates.size();
        double available = Math.max(0, earned - used - pending);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("earned", earned);
        res.put("used", used);
        res.put("pending", pending);
        res.put("available", available);
        res.put("dates", dates);
        return res;
    }

    private Map<String, Object> empty() {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("earned", 0.0);
        res.put("used", 0.0);
        res.put("pending", 0.0);
        res.put("available", 0.0);
        res.put("dates", List.of());
        return res;
    }
}
