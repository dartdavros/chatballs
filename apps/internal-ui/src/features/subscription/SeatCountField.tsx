import { useId } from "react";
import { Icon } from "../../shared/icons";
import { t } from "../../i18n";

const MAX_SEATS = 2147483647;
export function seatCount(value: string) {
  const count = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(count) && count >= 1 && count <= MAX_SEATS ? count : null;
}

export function SeatCountField({value,error,onChange}:{value:string;error?:string;onChange:(value:string)=>void}) {
  const id=useId(),count=seatCount(value),errorId=`${id}-error`;
  function stepBy(delta:number){
    if(count===null)return;
    const next=count+delta;
    if(next>=1&&next<=MAX_SEATS)onChange(String(next));
  }
  return <div className={`seats-count-field readonly-field form-field is-editable${error?" is-invalid":""}`}>
    <label htmlFor={id}>{t("subscription.seats_label")}</label>
    <div className="seats-stepper">
      <button type="button" className="ui-icon-button is-bare" aria-label={t("subscription.seats_decrease")} aria-controls={id}
        disabled={count===null||count<=1} onClick={()=>stepBy(-1)}><Icon name="minus" size={17}/></button>
      <input id={id} name="operatorSeats" type="number" inputMode="numeric" min={1} max={MAX_SEATS} step={1} required
        value={value} aria-invalid={!!error} aria-describedby={error?errorId:undefined} onChange={event=>onChange(event.target.value)}
        onKeyDown={event=>{
          if(event.key==="ArrowUp"||event.key==="ArrowDown"){
            event.preventDefault();stepBy(event.key==="ArrowUp"?1:-1);
          }
        }}/>
      <button type="button" className="ui-icon-button is-bare" aria-label={t("subscription.seats_increase")} aria-controls={id}
        disabled={count===null||count>=MAX_SEATS} onClick={()=>stepBy(1)}><Icon name="plus" size={17}/></button>
    </div>
    {error&&<small id={errorId} className="form-field-error" role="alert">{error}</small>}
  </div>;
}
