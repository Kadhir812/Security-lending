package com.hexaware.custodian_service.service.time;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** Indian business-date rules; persisted timestamps remain UTC instants. */
public final class BusinessDates {
  public static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

  private BusinessDates() {}

  public static LocalDate today(Clock clock) {
    return LocalDate.now(clock.withZone(ZONE));
  }

  public static LocalDate from(Instant instant) {
    return instant.atZone(ZONE).toLocalDate();
  }

  public static Instant startOfNextDate(LocalDate date) {
    return date.plusDays(1).atStartOfDay(ZONE).toInstant();
  }

  public static Instant startOfDate(LocalDate date) {
    return date.atStartOfDay(ZONE).toInstant();
  }

  /** Next weekday after the trade date. No public-holiday calendar is configured. */
  public static LocalDate nextBusinessDay(LocalDate tradeDate) {
    LocalDate result = tradeDate.plusDays(1);
    while (result.getDayOfWeek() == DayOfWeek.SATURDAY
        || result.getDayOfWeek() == DayOfWeek.SUNDAY) {
      result = result.plusDays(1);
    }
    return result;
  }
}
