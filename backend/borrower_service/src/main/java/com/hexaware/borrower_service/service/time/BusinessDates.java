package com.hexaware.borrower_service.service.time;

import java.time.DayOfWeek;
import java.time.LocalDate;

/** T+1 weekday calculation for Indian-market loan request dates. */
public final class BusinessDates {
  private BusinessDates() {}

  public static LocalDate nextBusinessDay(LocalDate tradeDate) {
    LocalDate result = tradeDate.plusDays(1);
    while (result.getDayOfWeek() == DayOfWeek.SATURDAY
        || result.getDayOfWeek() == DayOfWeek.SUNDAY) {
      result = result.plusDays(1);
    }
    return result;
  }
}
