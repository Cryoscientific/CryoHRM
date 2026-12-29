package com.cryoscientific.hrm.attendance;

import java.time.LocalDate;
import java.time.MonthDay;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Official CryoScientific Systems company holiday calendar (mapped by month & day).
 */
public final class CompanyHolidays {

    public record Holiday(String label, String shortCode) {}

    private static final Map<MonthDay, Holiday> HOLIDAYS = new LinkedHashMap<>();

    static {
        HOLIDAYS.put(MonthDay.of(1, 1), new Holiday("New Year", "NY"));
        HOLIDAYS.put(MonthDay.of(1, 14), new Holiday("Pongal", "PG"));
        HOLIDAYS.put(MonthDay.of(1, 15), new Holiday("Pongal", "PG"));
        HOLIDAYS.put(MonthDay.of(1, 16), new Holiday("Pongal", "PG"));
        HOLIDAYS.put(MonthDay.of(1, 26), new Holiday("Republic Day", "RD"));
        HOLIDAYS.put(MonthDay.of(4, 10), new Holiday("Tamil New Year", "TNY"));
        HOLIDAYS.put(MonthDay.of(5, 1), new Holiday("Labour Day", "LD"));
        HOLIDAYS.put(MonthDay.of(5, 17), new Holiday("Bakrid", "BK"));
        HOLIDAYS.put(MonthDay.of(8, 24), new Holiday("Krishna Jayanthi", "KJ"));
        HOLIDAYS.put(MonthDay.of(9, 4), new Holiday("Vinayakar Chaturthi", "VC"));
        HOLIDAYS.put(MonthDay.of(10, 2), new Holiday("Gandhi Jayanthi", "GJ"));
        HOLIDAYS.put(MonthDay.of(10, 8), new Holiday("Ayutha Pooja", "AP"));
        HOLIDAYS.put(MonthDay.of(10, 9), new Holiday("Vijayadasami", "VD"));
        HOLIDAYS.put(MonthDay.of(10, 28), new Holiday("Deepavali", "DP"));
        HOLIDAYS.put(MonthDay.of(12, 25), new Holiday("Christmas", "XMAS"));
    }

    private CompanyHolidays() {}

    public static Holiday find(LocalDate date) {
        if (date == null) {
            return null;
        }
        return HOLIDAYS.get(MonthDay.from(date));
    }

    public static boolean isHoliday(LocalDate date) {
        return find(date) != null;
    }

    public static Map<MonthDay, Holiday> all() {
        return HOLIDAYS;
    }
}
