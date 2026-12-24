import FishCom from '../fishCom/fishCom'
import './loadingCom.css'

// The fish swims while we wait for the database
function LoadingCom() {
  return (
    <div className="loading" role="status">
      <FishCom />
      Loading...
    </div>
  )
}

export default LoadingCom
